import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { createRequire } from "node:module";
import esbuild from "esbuild";
import WebSocket from "ws";

const require = createRequire(import.meta.url);

// PNG mínimo válido 1x1 pixel (RGBA) para testes sem Base64 em JSON
const TINY_PNG_BUFFER = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf00000301010018dd8db00000000049454e44ae426082",
  "hex"
);

async function runTests() {
  const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), "comfyui-studio-v130a-"));
  const bundleOut = path.join(tmpRoot, "bundle.cjs");
  const runtimeDataDir = path.join(tmpRoot, "runtime_data");
  const mirrorDir = path.join(tmpRoot, "mirror_out");
  const testPort = 19189;

  try {
    // Compila ProjectStore + StudioBridgeServer + BridgeJobRunner para execução isolada em Node
    const entryCode = `
      export { ProjectStore, ProjectStoreError } from "./src/main/projectStore.ts";
      export { StudioBridgeServer } from "./src/main/studioBridgeServer.ts";
      export { BridgeJobRunner } from "./src/main/bridgeJobRunner.ts";
      export { detectExternalProject, writeProjectManifest } from "./src/main/projectConnector.ts";
      export {
        buildCharacterSlotKey,
        buildSceneSlotKey,
        resolveTagsWithOverride,
        suggestOutfitCategory,
        DARK_AGES_DEFAULT_OUTFIT_CATEGORIES
      } from "./src/shared/projectTypes.ts";
      export {
        normalizeTagCore,
        deduplicateTags,
        sanitizeCharacterAppStateTags,
        resolveActiveExpressionTags,
        applyModeScopedNegative,
        detectCommonTagTypos
      } from "./src/shared/tagSanitizer.ts";
      export { compilePrompts } from "./src/shared/promptCompiler.ts";
    `;
    await esbuild.build({
      stdin: {
        contents: entryCode,
        resolveDir: process.cwd(),
        loader: "ts"
      },
      bundle: true,
      platform: "node",
      format: "cjs",
      outfile: bundleOut,
      external: ["electron", "bufferutil", "utf-8-validate"]
    });

    const {
      ProjectStore,
      StudioBridgeServer,
      BridgeJobRunner,
      detectExternalProject,
      writeProjectManifest,
      buildCharacterSlotKey,
      resolveTagsWithOverride,
      suggestOutfitCategory,
      DARK_AGES_DEFAULT_OUTFIT_CATEGORIES,
      normalizeTagCore,
      deduplicateTags,
      sanitizeCharacterAppStateTags,
      resolveActiveExpressionTags,
      applyModeScopedNegative,
      detectCommonTagTypos,
      compilePrompts
    } = require(bundleOut);

    // =========================================================================
    // 1. TESTES DE PROJECTSTORE + SPLIT OWNERSHIP + ESPELHAMENTO OFFLINE 0ms
    // =========================================================================
    const store = new ProjectStore(runtimeDataDir);

    const { project, created } = await store.upsertProject({
      id: "dark-ages-chronicle",
      name: "Dark Ages Chronicle",
      appType: "dark_ages_chronicle",
      defaultStyleId: "illustrious_anime_wai_v170",
      resolutionPolicy: "approved_only",
      mirrorDir
    });
    assert.equal(created, true);
    assert.equal(project.id, "dark-ages-chronicle");
    assert.equal(project.mirrorDir, mirrorDir);

    // Primeiro sync (app externo cria personagem e cenário)
    const sync1 = await store.syncProjectEntities("dark-ages-chronicle", {
      characters: [
        {
          id: "jeanette",
          name: "Jeanette Voerman",
          identityTags: ["1girl", "blonde hair", "twintails"],
          faceTags: ["blue eyes", "smirk"],
          bodyTags: ["slim"],
          outfits: [
            {
              id: "corte_rubi",
              name: "Corte Rubi",
              tags: ["red dress", "choker", "fishnets"]
            }
          ],
          states: [
            { id: "normal", label: "Normal", expressionTags: ["confident smile"] },
            { id: "faminto", label: "Faminto", expressionTags: ["fangs", "red glow eyes"] }
          ]
        }
      ],
      scenes: [
        {
          id: "salao_trono",
          name: "Salão do Trono",
          environmentTags: ["gothic throne room", "stone pillars", "stained glass"],
          lightingTags: ["candlelight", "dramatic shadows"],
          states: [{ id: "noite", label: "Noite", tags: ["moonlight", "night"] }]
        }
      ]
    });
    assert.equal(sync1.createdCharacters, 1);
    assert.equal(sync1.createdScenes, 1);

    // Studio edita studioDirection e vincula ficha (dono: Studio)
    await store.updateCharacterDirection("dark-ages-chronicle", "jeanette", {
      styleIdOverride: "illustrious_anime_wai_v170",
      faceRefImage: "refs/jeanette_face.png",
      lockedSeed: 777123,
      extraPositiveTags: "cinematic lighting",
      loras: [{ name: "gothic_style.safetensors", strengthModel: 0.75, strengthClip: 0.75, enabled: true }]
    });
    await store.linkStudioEntity("dark-ages-chronicle", "character", "jeanette", "studio_char_jeanette");

    // Cria variante em assets/ e aprova como Oficial
    const slotKeyNormal = buildCharacterSlotKey("sprite", "corte_rubi", "normal");
    const assetFile1 = store.buildUniqueAssetFileName("jeanette", slotKeyNormal, ".png");
    const assetAbs1 = store.resolveAssetAbsolutePath("dark-ages-chronicle", assetFile1);
    await fsp.writeFile(assetAbs1, TINY_PNG_BUFFER);

    const added1 = await store.addSlotVariant({
      projectId: "dark-ages-chronicle",
      targetType: "character",
      entityId: "jeanette",
      slotKey: slotKeyNormal,
      mode: "sprite",
      outfitId: "corte_rubi",
      stateId: "normal",
      fileName: assetFile1,
      width: 832,
      height: 1216,
      seed: 777123,
      engineUsed: "illustrious",
      styleId: "illustrious_anime_wai_v170",
      promptUsed: "1girl, blonde hair",
      negativeUsed: "low quality",
      autoApproveIfFirst: false
    });
    assert.equal(added1.autoApproved, false);

    // Aprova variante -> deve gerar studio_manifest.json e copiar arquivo para mirrorDir/files/
    const approved = await store.approveSlotVariant(
      "dark-ages-chronicle",
      "character",
      "jeanette",
      slotKeyNormal,
      added1.variant.variantId
    );
    assert.equal(approved.mirrorResult.ok, true);
    assert.equal(approved.mirrorResult.copiedFiles, 1);
    assert.equal(approved.mirrorResult.totalOfficialSlots, 1);

    const manifestPath = path.join(mirrorDir, "studio_manifest.json");
    assert.equal(fs.existsSync(manifestPath), true, "studio_manifest.json deve existir");
    const manifest = JSON.parse(await fsp.readFile(manifestPath, "utf-8"));
    assert.equal(manifest.schemaVersion, "1.3.0");
    assert.equal(manifest.projectId, "dark-ages-chronicle");
    const manifestEntry = manifest.slots[`character:jeanette:${slotKeyNormal}`];
    assert.ok(manifestEntry, "Slot oficial deve constar no studio_manifest.json");
    assert.equal(manifestEntry.seed, 777123);
    assert.equal(fs.existsSync(path.join(mirrorDir, manifestEntry.file)), true);

    // Segundo sync altera appState — DEVE preservar 100% de studioDirection, link e slots!
    const sync2 = await store.syncProjectEntities("dark-ages-chronicle", {
      characters: [
        {
          id: "jeanette",
          name: "Jeanette Voerman (Atualizada)",
          identityTags: ["1girl", "blonde hair", "twintails", "vampire"],
          faceTags: ["blue eyes", "fangs"],
          bodyTags: ["slim"],
          outfits: [
            { id: "corte_rubi", name: "Corte Rubi v2", tags: ["crimson dress"] }
          ],
          states: [
            { id: "normal", label: "Normal", expressionTags: ["smile"] },
            { id: "faminto", label: "Faminto", expressionTags: ["bloodthirsty"] }
          ]
        }
      ]
    });
    assert.equal(sync2.updatedCharacters, 1);
    const charAfterSync = await store.getCharacter("dark-ages-chronicle", "jeanette");
    assert.equal(charAfterSync.appState.name, "Jeanette Voerman (Atualizada)");
    assert.equal(charAfterSync.studioDirection.lockedSeed, 777123, "Split Ownership violado: lockedSeed perdido");
    assert.equal(
      charAfterSync.studioDirection.faceRefImage,
      "refs/jeanette_face.png",
      "Split Ownership violado: faceRefImage perdido"
    );
    assert.equal(charAfterSync.linkedStudioCharacterId, "studio_char_jeanette");
    assert.equal(
      charAfterSync.slots[slotKeyNormal].officialVariantId,
      added1.variant.variantId,
      "Split Ownership violado: slot oficial perdido"
    );

    // Testa fallback 0ms (pedindo estado 'faminto' inexistente -> cai para 'normal')
    const fallbackRes = await store.resolveExistingSlot("dark-ages-chronicle", {
      targetType: "character",
      entityId: "jeanette",
      mode: "sprite",
      outfitId: "corte_rubi",
      stateId: "faminto"
    });
    assert.ok(fallbackRes);
    assert.equal(fallbackRes.isFallback, true);
    assert.equal(fallbackRes.slotKey, slotKeyNormal);
    assert.equal(fallbackRes.fallbackFromSlotKey, "sprite__corte_rubi__faminto");

    // Testa rejeição de variante não-oficial (registra seed e remove arquivo)
    const assetFile2 = store.buildUniqueAssetFileName("jeanette", slotKeyNormal, ".png");
    const assetAbs2 = store.resolveAssetAbsolutePath("dark-ages-chronicle", assetFile2);
    await fsp.writeFile(assetAbs2, TINY_PNG_BUFFER);
    const added2 = await store.addSlotVariant({
      projectId: "dark-ages-chronicle",
      targetType: "character",
      entityId: "jeanette",
      slotKey: slotKeyNormal,
      mode: "sprite",
      outfitId: "corte_rubi",
      stateId: "normal",
      fileName: assetFile2,
      seed: 999999,
      engineUsed: "illustrious",
      styleId: "illustrious_anime_wai_v170",
      promptUsed: "bad",
      negativeUsed: "bad"
    });
    const rejected = await store.rejectSlotVariant(
      "dark-ages-chronicle",
      "character",
      "jeanette",
      slotKeyNormal,
      added2.variant.variantId,
      true
    );
    assert.equal(rejected.deletedFile, true);
    assert.equal(fs.existsSync(assetAbs2), false);
    assert.ok(rejected.slot.rejectedSeeds.includes(999999));

    // Testa criação manual de personagem, roupa, estado e cenário + preservação de Split Ownership
    const manualChar = await store.upsertManualCharacter("dark-ages-chronicle", {
      id: "therese",
      name: "Therese Voerman",
      identityTags: ["1girl", "blonde hair"],
      faceTags: ["glasses", "serious"]
    });
    assert.equal(manualChar.id, "therese");
    const withOutfit = await store.upsertCharacterOutfit("dark-ages-chronicle", "therese", {
      id: "terno_executivo",
      name: "Terno Executivo",
      tags: ["business suit", "pencil skirt"]
    });
    assert.ok(withOutfit.appState.outfits.some((o) => o.id === "terno_executivo"));
    const withState = await store.upsertCharacterState("dark-ages-chronicle", "therese", {
      id: "irritada",
      label: "Irritada",
      expressionTags: ["glare", "furrowed brow"]
    });
    assert.ok(withState.appState.states.some((s) => s.id === "irritada"));

    // Testa tagOverrides (merge com removedTags + replace) preservados após novo sync (Split Ownership V1.3.1)
    await store.updateCharacterDirection("dark-ages-chronicle", "jeanette", {
      faceRefMode: "sprite_safe",
      faceRefWeight: 0.55,
      tagOverrides: {
        mode: "merge",
        identityTags: ["gothic makeup"],
        removedTags: ["twintails"],
        outfitOverrides: {
          corte_rubi: { mode: "replace", tags: ["crimson velvet gown", "silver choker"] }
        }
      }
    });

    await store.syncProjectEntities("dark-ages-chronicle", {
      characters: [
        {
          id: "jeanette",
          name: "Jeanette Voerman (Sync v3)",
          identityTags: ["1girl", "blonde hair", "twintails", "vampire"],
          faceTags: ["blue eyes"],
          bodyTags: ["slim"],
          outfits: [{ id: "corte_rubi", name: "Corte Rubi v3", tags: ["old dress"] }],
          states: [{ id: "normal", label: "Normal", expressionTags: ["smile"] }]
        }
      ]
    });

    const charAfterTagSync = await store.getCharacter("dark-ages-chronicle", "jeanette");
    assert.equal(charAfterTagSync.studioDirection.faceRefMode, "sprite_safe");
    assert.equal(charAfterTagSync.studioDirection.tagOverrides?.mode, "merge");
    const mergedIdentity = resolveTagsWithOverride(
      charAfterTagSync.appState.identityTags,
      charAfterTagSync.studioDirection.tagOverrides?.identityTags,
      charAfterTagSync.studioDirection.tagOverrides?.mode,
      charAfterTagSync.studioDirection.tagOverrides?.removedTags
    );
    assert.ok(!mergedIdentity.includes("twintails"), "removedTags deve suprimir 'twintails' em merge");
    assert.ok(mergedIdentity.includes("gothic makeup"), "override deve somar 'gothic makeup' em merge");
    assert.ok(mergedIdentity.includes("vampire"), "tag do appState deve ser mantida em merge");

    const replacedOutfit = resolveTagsWithOverride(
      charAfterTagSync.appState.outfits[0].tags,
      charAfterTagSync.studioDirection.tagOverrides?.outfitOverrides?.corte_rubi?.tags,
      charAfterTagSync.studioDirection.tagOverrides?.outfitOverrides?.corte_rubi?.mode
    );
    assert.deepEqual(replacedOutfit, ["crimson velvet gown", "silver choker"]);

    // Testa proteção anti path-traversal
    assert.throws(() => store.resolveAssetAbsolutePath("dark-ages-chronicle", "../project.json"));
    assert.throws(() => store.assertSafeSlug("../../windows", "projectId"));

    console.log("[PASS] ProjectStore: Split Ownership, Fallback 0ms, Reject Seeds, Manual CRUD, Anti-Traversal e Espelhamento studio_manifest.json OK.");

    // =========================================================================
    // 2. TESTES REAIS DO STUDIO BRIDGE SERVER (HTTP REST + WEBSOCKET)
    // =========================================================================
    const mockJobRunner = new BridgeJobRunner({
      fileStore: { loadLibrary: () => ({ styles: [] }), loadWorkflowWithMap: () => { throw new Error("not used"); } },
      projectStore: store,
      comfy: { freeMemory: async () => ({ ok: true }) },
      guard: {},
      galleryStore: { recordGeneratedImages: () => {} },
      uploadRefImages: async () => ({})
    });

    const server = new StudioBridgeServer({
      appVersion: "1.3.4",
      projectStore: store,
      jobRunner: mockJobRunner,
      getComfyHealth: async () => ({ connected: false })
    });

    const status = await server.start({
      enabled: true,
      host: "127.0.0.1",
      port: testPort,
      authToken: "",
      autoStart: true
    });
    assert.equal(status.running, true);
    assert.equal(status.port, testPort);

    const base = `http://127.0.0.1:${testPort}`;

    // Conecta WebSocket e verifica bridge.hello + broadcast ao vivo de project.synced
    const wsEvents = [];
    const ws = new WebSocket(`ws://127.0.0.1:${testPort}/ws?projectId=test-ws-proj`);
    await new Promise((resolve, reject) => {
      ws.once("message", (raw) => {
        const msg = JSON.parse(raw.toString("utf8"));
        wsEvents.push(msg);
        resolve();
      });
      ws.once("error", reject);
    });
    assert.equal(wsEvents[0].type, "bridge.hello");

    // GET /api/v1/health
    const healthRes = await fetch(`${base}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.bridge.wsClients, 1);

    // POST /api/v1/projects/register
    const regRes = await fetch(`${base}/api/v1/projects/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "test-ws-proj",
        name: "Projeto Teste API",
        appType: "renpy",
        resolutionPolicy: "approved_only"
      })
    });
    assert.equal(regRes.status, 201);
    const regJson = await regRes.json();
    assert.equal(regJson.ok, true);

    // Escuta evento project.synced no WS
    const syncedEventPromise = new Promise((resolve) => {
      const handler = (raw) => {
        const msg = JSON.parse(raw.toString("utf8"));
        if (msg.type === "project.synced") {
          ws.off("message", handler);
          resolve(msg);
        }
      };
      ws.on("message", handler);
    });

    // POST /api/v1/projects/:id/sync
    const syncRes = await fetch(`${base}/api/v1/projects/test-ws-proj/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        characters: [{ id: "hero", name: "Hero", identityTags: ["1boy", "black hair"] }]
      })
    });
    assert.equal(syncRes.status, 200);
    const syncJson = await syncRes.json();
    assert.equal(syncJson.ok, true);
    assert.equal(syncJson.syncedCharacters, 1);

    const wsSynced = await syncedEventPromise;
    assert.equal(wsSynced.projectId, "test-ws-proj");

    // GET /api/v1/projects/:id/catalog
    const catRes = await fetch(`${base}/api/v1/projects/dark-ages-chronicle/catalog`);
    assert.equal(catRes.status, 200);
    const catJson = await catRes.json();
    assert.equal(catJson.ok, true);
    assert.equal(catJson.stats.characterCount, 2);
    assert.equal(catJson.stats.officialSlots, 1);

    // POST /api/v1/projects/:id/resolve (slot oficial -> 200 ready em 0ms)
    const resolveExact = await fetch(`${base}/api/v1/projects/dark-ages-chronicle/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetType: "character",
        entityId: "jeanette",
        outfitId: "corte_rubi",
        stateId: "normal",
        mode: "sprite"
      })
    });
    assert.equal(resolveExact.status, 200);
    const resolveExactJson = await resolveExact.json();
    assert.equal(resolveExactJson.status, "ready");
    assert.equal(resolveExactJson.asset.isOfficial, true);

    // GET /api/v1/projects/:id/files/:fileName (streaming PNG direto do disco)
    const fileRes = await fetch(resolveExactJson.asset.fileUrl);
    assert.equal(fileRes.status, 200);
    assert.equal(fileRes.headers.get("content-type"), "image/png");
    const streamedBytes = Buffer.from(await fileRes.arrayBuffer());
    assert.equal(streamedBytes.equals(TINY_PNG_BUFFER), true);

    // POST /resolve com política approved_only e slot ausente (sem disparar GPU!)
    const resolvePending = await fetch(`${base}/api/v1/projects/test-ws-proj/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetType: "character",
        entityId: "hero",
        mode: "sprite"
      })
    });
    assert.equal(resolvePending.status, 200);
    const resolvePendingJson = await resolvePending.json();
    assert.equal(resolvePendingJson.status, "pending_review");

    // Testa commitImageFileToSlot (Round-Trip V1.3.1) + atualização de studio_manifest.json + evento WS slot.updated
    const wsDark = new WebSocket(`ws://127.0.0.1:${testPort}/ws?projectId=dark-ages-chronicle`);
    await new Promise((resolve, reject) => {
      wsDark.once("message", () => resolve());
      wsDark.once("error", reject);
    });
    const slotUpdatedPromise = new Promise((resolve) => {
      const handler = (raw) => {
        const msg = JSON.parse(raw.toString("utf8"));
        if (msg.type === "slot.updated") {
          wsDark.off("message", handler);
          resolve(msg);
        }
      };
      wsDark.on("message", handler);
    });

    const roundTripSrcFile = path.join(tmpRoot, "studio_generated_roundtrip.png");
    await fsp.writeFile(roundTripSrcFile, TINY_PNG_BUFFER);
    const slotKeyFaminto = buildCharacterSlotKey("sprite", "corte_rubi", "faminto");
    const committed = await store.commitImageFileToSlot({
      projectId: "dark-ages-chronicle",
      targetType: "character",
      entityId: "jeanette",
      slotKey: slotKeyFaminto,
      mode: "sprite",
      outfitId: "corte_rubi",
      stateId: "faminto",
      sourceFilePath: roundTripSrcFile,
      seed: 424242,
      engineUsed: "illustrious",
      styleId: "illustrious_anime_wai_v170",
      promptUsed: "full body, 1girl, fangs",
      negativeUsed: "close-up",
      approveAsOfficial: true
    });
    assert.equal(committed.slot.officialVariantId, committed.variant.variantId);
    assert.equal(committed.mirrorResult?.ok, true);

    const manifestAfterCommit = JSON.parse(await fsp.readFile(manifestPath, "utf-8"));
    assert.ok(
      manifestAfterCommit.slots[`character:jeanette:${slotKeyFaminto}`],
      "commitImageFileToSlot deve atualizar studio_manifest.json com o novo slot oficial"
    );

    mockJobRunner.emitEvent(
      "slot.updated",
      {
        action: "approved",
        targetType: "character",
        entityId: "jeanette",
        slotKey: slotKeyFaminto,
        slot: committed.slot,
        variant: committed.variant
      },
      "dark-ages-chronicle"
    );
    const wsSlotEv = await slotUpdatedPromise;
    assert.equal(wsSlotEv.type, "slot.updated");
    assert.equal(wsSlotEv.payload.slotKey, slotKeyFaminto);
    wsDark.close();

    ws.close();

    // =========================================================================
    // 3. TESTES V1.3.2: storyScenes, Exportação Bidirecional, Faxina & Exclusão Segura
    // =========================================================================
    // 3.1 Sync com storyScenes + marcação isNew + preservação Split Ownership
    const storySync1 = await store.syncProjectEntities("dark-ages-chronicle", {
      storyScenes: [
        {
          id: "audiencia_corte",
          title: "Audiência na Corte",
          category: "corte",
          participantIds: ["jeanette", "therese"],
          roomId: "salao_trono",
          poseTags: ["standing", "dramatic conversation"],
          contextTags: ["candlelight", "throne room"],
          recommendedMode: "stage_multi"
        }
      ]
    });
    assert.equal(storySync1.createdStoryScenes, 1);
    const story1 = await store.getStoryScene("dark-ages-chronicle", "audiencia_corte");
    assert.equal(story1.isNew, true, "storyScene recém-criada via sync deve ter isNew=true");

    await store.updateStorySceneDirection("dark-ages-chronicle", "audiencia_corte", {
      lockedSeed: 555777,
      tagOverrides: { mode: "merge", poseTags: ["eye contact"] }
    });
    await store.markProjectEntitiesSeen("dark-ages-chronicle", {
      targetType: "story_scene",
      entityId: "audiencia_corte"
    });
    // Novo sync atualiza appState mas preserva studioDirection
    await store.syncProjectEntities("dark-ages-chronicle", {
      storyScenes: [
        {
          id: "audiencia_corte",
          title: "Audiência na Corte v2",
          category: "corte",
          participantIds: ["jeanette", "therese"],
          poseTags: ["standing"],
          contextTags: ["gothic hall"],
          recommendedMode: "stage_multi"
        }
      ]
    });
    const story2 = await store.getStoryScene("dark-ages-chronicle", "audiencia_corte");
    assert.equal(story2.appState.title, "Audiência na Corte v2");
    assert.equal(story2.isNew, false);
    assert.equal(story2.studioDirection.lockedSeed, 555777, "Split Ownership de storyScene violado");

    // 3.2 Exportação Estúdio Livre -> Projeto + Fila exports.json + GET /exports + POST /ack + WS studio.entity_exported
    const wsExp = new WebSocket(`ws://127.0.0.1:${testPort}/ws?projectId=dark-ages-chronicle`);
    await new Promise((resolve, reject) => {
      wsExp.once("message", () => resolve());
      wsExp.once("error", reject);
    });
    const exportedEventPromise = new Promise((resolve) => {
      const handler = (raw) => {
        const msg = JSON.parse(raw.toString("utf8"));
        if (msg.type === "studio.entity_exported") {
          wsExp.off("message", handler);
          resolve(msg);
        }
      };
      wsExp.on("message", handler);
    });

    const expRes = await store.exportStudioEntityToProject(
      "dark-ages-chronicle",
      "outfit",
      {
        id: "vestido_noite",
        name: "Vestido da Noite",
        tags: "black lace dress, gothic jewelry",
        natural: "black lace dress"
      },
      { targetCharacterIds: ["jeanette"], queueForExternalApp: true }
    );
    assert.ok(expRes.exportItem?.exportId);
    mockJobRunner.emitEvent(
      "studio.entity_exported",
      { exportItem: expRes.exportItem },
      "dark-ages-chronicle"
    );
    const wsExpEv = await exportedEventPromise;
    assert.equal(wsExpEv.type, "studio.entity_exported");

    const getExportsRes = await fetch(`${base}/api/v1/projects/dark-ages-chronicle/exports`);
    assert.equal(getExportsRes.status, 200);
    const getExportsJson = await getExportsRes.json();
    assert.ok(
      getExportsJson.exports.some((e) => e.exportId === expRes.exportItem.exportId && e.status === "pending")
    );

    const ackEventPromise = new Promise((resolve) => {
      const handler = (raw) => {
        const msg = JSON.parse(raw.toString("utf8"));
        if (msg.type === "studio.export_acknowledged") {
          wsExp.off("message", handler);
          resolve(msg);
        }
      };
      wsExp.on("message", handler);
    });

    const ackRes = await fetch(
      `${base}/api/v1/projects/dark-ages-chronicle/exports/${encodeURIComponent(expRes.exportItem.exportId)}/ack`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          savedTo: "content/v20_dark_ages/outfits.json",
          category: "intima",
          note: "Salvo na aba Íntima"
        })
      }
    );
    assert.equal(ackRes.status, 200);
    const ackJson = await ackRes.json();
    assert.equal(ackJson.exportItem.status, "acknowledged");
    assert.equal(ackJson.exportItem.ackDetails?.savedTo, "content/v20_dark_ages/outfits.json");
    assert.equal(ackJson.exportItem.ackDetails?.category, "intima");
    const wsAckEv = await ackEventPromise;
    assert.equal(wsAckEv.type, "studio.export_acknowledged");
    assert.equal(wsAckEv.payload.ackDetails?.category, "intima");

    const getPendingAfterAck = await fetch(`${base}/api/v1/projects/dark-ages-chronicle/exports`, {
      headers: { Connection: "close" }
    });
    const getPendingAfterAckJson = await getPendingAfterAck.json();
    assert.equal(
      getPendingAfterAckJson.exports.some((e) => e.exportId === expRes.exportItem.exportId),
      false
    );
    wsExp.close();

    // 3.3 Faxina segura de variantes não-oficiais preservando 100% das oficiais e studio_manifest.json
    const extraFile = store.buildUniqueAssetFileName("jeanette", slotKeyNormal, ".png");
    const extraAbs = store.resolveAssetAbsolutePath("dark-ages-chronicle", extraFile);
    await fsp.writeFile(extraAbs, TINY_PNG_BUFFER);
    await store.addSlotVariant({
      projectId: "dark-ages-chronicle",
      targetType: "character",
      entityId: "jeanette",
      slotKey: slotKeyNormal,
      mode: "sprite",
      outfitId: "corte_rubi",
      stateId: "normal",
      fileName: extraFile,
      seed: 123456,
      engineUsed: "illustrious",
      styleId: "illustrious_anime_wai_v170",
      promptUsed: "extra",
      negativeUsed: "extra",
      autoApproveIfFirst: false
    });
    const cleanupRes = await store.cleanupNonOfficialVariants("dark-ages-chronicle", {
      keepLatestIfNoOfficial: true
    });
    assert.ok(cleanupRes.removedFilesCount >= 1, "Faxina deve remover variante extra não-oficial");
    assert.equal(fs.existsSync(extraAbs), false, "Arquivo extra deve ter sido removido do disco");
    assert.equal(fs.existsSync(assetAbs1), true, "Arquivo ★ Oficial deve permanecer intacto no disco");
    const manifestAfterCleanup = JSON.parse(await fsp.readFile(manifestPath, "utf-8"));
    assert.ok(manifestAfterCleanup.slots[`character:jeanette:${slotKeyNormal}`]);

    // 3.4 Exclusão segura + anti path-traversal
    await assert.rejects(() => store.deleteCharacter("dark-ages-chronicle", "../project.json"));
    const delChar = await store.deleteCharacter("dark-ages-chronicle", "therese", false);
    assert.equal(delChar.ok, true);
    assert.equal(await store.getCharacter("dark-ages-chronicle", "therese"), null);

    console.log("[PASS] V1.3.2: storyScenes, Exportação Bidirecional (REST+WS+ACK), Faxina Segura e Exclusão Anti-Traversal OK.");

    // =========================================================================
    // 4. TESTES V1.3.3: suggestOutfitCategory, Auto-Detector de Engines & folder_sync
    // =========================================================================
    assert.equal(
      suggestOutfitCategory(["lace lingerie", "garter", "stockings"], "Lingerie Vulgar", DARK_AGES_DEFAULT_OUTFIT_CATEGORIES).categoryId,
      "intima"
    );
    assert.equal(
      suggestOutfitCategory(["velvet gown", "victorian dress"], "Vestido de Corte", DARK_AGES_DEFAULT_OUTFIT_CATEGORIES).categoryId,
      "corte"
    );
    assert.equal(
      suggestOutfitCategory(["maid outfit", "apron"], "Fantasia Criada", DARK_AGES_DEFAULT_OUTFIT_CATEGORIES).categoryId,
      "cosplay"
    );
    assert.equal(
      suggestOutfitCategory(["towel", "wet", "steam"], "Banho Termal", DARK_AGES_DEFAULT_OUTFIT_CATEGORIES).categoryId,
      "banho"
    );
    assert.equal(
      suggestOutfitCategory(["leather cloak", "hood", "boots"], "Capa de Viagem", DARK_AGES_DEFAULT_OUTFIT_CATEGORIES).categoryId,
      "viagem"
    );

    // Simula diretórios de engines: Ren'Py, RPG Maker, Godot, Dark Ages Chronicle e manifesto
    const renpyDir = path.join(tmpRoot, "MyRenpyVN");
    await fsp.mkdir(path.join(renpyDir, "game"), { recursive: true });
    await fsp.writeFile(path.join(renpyDir, "game", "script.rpy"), "label start:\n  return\n");
    const detRenpy = await detectExternalProject(renpyDir);
    assert.equal(detRenpy.appType, "renpy");
    assert.equal(detRenpy.connectionMode, "folder_sync");
    assert.equal(detRenpy.paths.spritesDir, "game/images/sprites");

    const rpgDir = path.join(tmpRoot, "MyRpgMaker");
    await fsp.mkdir(rpgDir, { recursive: true });
    await fsp.writeFile(path.join(rpgDir, "game.rmmzproject"), "RPGMZ");
    const detRpg = await detectExternalProject(rpgDir);
    assert.equal(detRpg.appType, "rpgmaker");
    assert.equal(detRpg.connectionMode, "folder_sync");

    const godotDir = path.join(tmpRoot, "MyGodotGame");
    await fsp.mkdir(godotDir, { recursive: true });
    await fsp.writeFile(path.join(godotDir, "project.godot"), "[application]\n");
    const detGodot = await detectExternalProject(godotDir);
    assert.equal(detGodot.appType, "godot");
    assert.equal(detGodot.connectionMode, "folder_sync");

    const dacDir = path.join(tmpRoot, "DarkAgesChronicle");
    await fsp.mkdir(path.join(dacDir, "content", "v20_dark_ages"), { recursive: true });
    const detDac = await detectExternalProject(dacDir);
    assert.equal(detDac.appType, "dark_ages_chronicle");
    assert.equal(detDac.connectionMode, "api_bridge");
    assert.equal(detDac.taxonomy.outfitCategories.length, 5);

    // Grava manifesto comfyui-studio.project.json e valida leitura prioritária
    await writeProjectManifest(renpyDir, {
      id: "my_renpy_vn",
      name: "Minha VN Ren'Py",
      appType: "renpy",
      connectionMode: "folder_sync",
      paths: detRenpy.paths,
      taxonomy: detRenpy.taxonomy,
      naming: detRenpy.naming
    });
    const detFromManifest = await detectExternalProject(renpyDir);
    assert.equal(detFromManifest.detectedSource, "manifest");
    assert.equal(detFromManifest.name, "Minha VN Ren'Py");

    // Testa folder_sync gravando sprite oficial direto na pasta game/images/sprites do Ren'Py
    await store.upsertProject({
      id: "my_renpy_vn",
      name: "Minha VN Ren'Py",
      appType: "renpy",
      connectionMode: "folder_sync",
      projectRootDir: renpyDir,
      paths: detRenpy.paths,
      naming: detRenpy.naming
    });
    await store.upsertManualCharacter("my_renpy_vn", { id: "alice", name: "Alice" });
    const renpySlotKey = buildCharacterSlotKey("sprite", "default", "normal");
    const renpySrcPng = path.join(tmpRoot, "alice_src.png");
    await fsp.writeFile(renpySrcPng, TINY_PNG_BUFFER);
    await store.commitImageFileToSlot({
      projectId: "my_renpy_vn",
      targetType: "character",
      entityId: "alice",
      slotKey: renpySlotKey,
      mode: "sprite",
      outfitId: "default",
      stateId: "normal",
      sourceFilePath: renpySrcPng,
      seed: 101,
      approveAsOfficial: true
    });
    const expectedRenpySprite = path.join(renpyDir, "game", "images", "sprites", "alice_default_normal.png");
    assert.equal(fs.existsSync(expectedRenpySprite), true, "folder_sync deve copiar sprite oficial para game/images/sprites/");

    console.log("[PASS] V1.3.3: suggestOutfitCategory, ackDetails+WS, Auto-Detector (Ren'Py/RPG Maker/Godot/DAC/Manifesto) e folder_sync OK.");

    // =========================================================================
    // 5. TESTES V1.3.4: Motor de Higiene Semântica, Ordem Canônica, Expressão & Negativo Contextual
    // =========================================================================
    // 5.1 Normalização canônica e deduplicação semântica (ponderada + sub-tags contidas + contagem)
    assert.equal(normalizeTagCore("(1girl:1.1)"), "1girl");
    assert.equal(normalizeTagCore("short_hair"), "short hair");
    const dedupCheck = deduplicateTags([
      "1girl",
      "(1girl:1.1)",
      "short_hair",
      "short hair",
      "bright green eyes",
      "green eyes",
      "calm composed expression",
      "composed expression"
    ]);
    assert.ok(dedupCheck.tags.includes("(1girl:1.1)"), "Deve preservar versão ponderada (1girl:1.1)");
    assert.equal(dedupCheck.tags.filter((t) => normalizeTagCore(t) === "1girl").length, 1);
    assert.equal(dedupCheck.tags.filter((t) => normalizeTagCore(t) === "short hair").length, 1);
    assert.ok(dedupCheck.tags.includes("bright green eyes"));
    assert.ok(!dedupCheck.tags.includes("green eyes"), "Deve descartar sub-tag redundante 'green eyes'");
    assert.ok(dedupCheck.tags.includes("calm composed expression"));
    assert.ok(!dedupCheck.tags.includes("composed expression"), "Deve descartar sub-tag redundante 'composed expression'");

    // Estilo mockado para testar buildGenerationRequestForProject completo
    const mockStyle = {
      id: "illustrious_anime_wai_v170",
      name: "Illustrious Test",
      category: "anime",
      family: "illustrious",
      isVPred: false,
      promptMode: "tags",
      defaultWorkflowId: "base_sdxl",
      defaultCheckpoint: "wai.safetensors",
      defaultVae: "baked",
      defaultUpscaler: "4x.pth",
      defaultFaceDetector: "",
      recommendedIpAdapter: { modelName: "", clipVisionName: "" },
      positivePrefix: "masterpiece, best quality",
      negativePrefix: "lowres, bad anatomy, 2girls, multiple girls",
      supportsIpAdapter: false,
      supportsControlNet: false,
      defaults: { steps: 24, cfg: 6, sampler: "euler_ancestral", scheduler: "normal", clipSkip: -2, width: 832, height: 1216 }
    };
    const promptRunner = new BridgeJobRunner({
      fileStore: {
        loadLibrary: () => ({ styles: [mockStyle] }),
        loadWorkflowWithMap: () => { throw new Error("not used"); }
      },
      projectStore: store,
      comfy: { freeMemory: async () => ({ ok: true }) },
      guard: {},
      galleryStore: { recordGeneratedImages: () => {} },
      uploadRefImages: async () => ({})
    });

    // 5.2 Caso Real 1: Heather Poe (bodyTags poluído + estado normal com composed expression, calm gaze + negativo com sprite tags)
    await store.syncProjectEntities("dark-ages-chronicle", {
      characters: [
        {
          id: "heather_poe",
          name: "Heather Poe",
          genderPresentation: "female",
          identityTags: ["heather poe", "1girl", "adult woman"],
          faceTags: [
            "fair skin",
            "long wavy blonde hair",
            "soft hazel eyes",
            "warm devoted smile",
            "soft affectionate eyes",
            "gentle gaze"
          ],
          bodyTags: [
            "1girl",
            "adult woman",
            "long wavy blonde hair",
            "soft hazel eyes",
            "warm devoted smile",
            "slender hourglass figure",
            "medium breasts"
          ],
          negativeTags: [
            "masculine",
            "complex background",
            "scenery",
            "furniture",
            "throne",
            "2girls",
            "multiple views"
          ],
          outfits: [
            { id: "default", name: "Vestido Simples", tags: ["cream linen dress", "apron"] }
          ],
          states: [
            { id: "normal", label: "Normal", expressionTags: ["composed expression", "calm gaze"] },
            { id: "assustada", label: "Assustada", expressionTags: ["scared expression", "teary eyes"] }
          ]
        }
      ]
    });

    const heather = await store.getCharacter("dark-ages-chronicle", "heather_poe");
    assert.deepEqual(
      heather.appState.bodyTags,
      ["slender hourglass figure", "medium breasts"],
      "bodyTags de Heather não pode conter tags vazadas de identity/face/expression"
    );
    assert.deepEqual(
      heather.appState.defaultExpressionTags,
      ["warm devoted smile", "soft affectionate eyes", "gentle gaze"],
      "Expressão padrão de Heather deve ser separada automaticamente de faceTags"
    );
    assert.deepEqual(
      heather.appState.negativeTags,
      ["masculine"],
      "negativeTags permanente do personagem deve remover tags de cenário/sprite"
    );

    const heatherProject = await store.requireProject("dark-ages-chronicle");
    const heatherNormalReq = await promptRunner.buildGenerationRequestForProject(
      heatherProject,
      { targetType: "character", entityId: "heather_poe", outfitId: "default", stateId: "normal", mode: "sprite" },
      "sprite",
      buildCharacterSlotKey("sprite", "default", "normal")
    );
    const heatherPosLower = heatherNormalReq.genReq.positivePrompt.toLowerCase();
    assert.ok(heatherPosLower.includes("warm devoted smile"), "Heather normal deve manter warm devoted smile");
    assert.ok(heatherPosLower.includes("soft affectionate eyes"), "Heather normal deve manter soft affectionate eyes");
    assert.ok(heatherPosLower.includes("gentle gaze"), "Heather normal deve manter gentle gaze");
    assert.ok(!heatherPosLower.includes("composed expression"), "Heather normal NÃO deve somar composed expression");
    assert.ok(!heatherPosLower.includes("calm gaze"), "Heather normal NÃO deve somar calm gaze");
    assert.equal(heatherPosLower.split("1girl").length - 1, 1, "1girl não pode se repetir no prompt final de Heather");
    assert.equal(heatherPosLower.split("long wavy blonde hair").length - 1, 1, "cabelo não pode se repetir");

    // Estado não-normal substitui defaultExpressionTags (nunca soma expressões conflitantes)
    const heatherScaredReq = await promptRunner.buildGenerationRequestForProject(
      heatherProject,
      { targetType: "character", entityId: "heather_poe", outfitId: "default", stateId: "assustada", mode: "portrait" },
      "portrait",
      buildCharacterSlotKey("portrait", "default", "assustada")
    );
    const heatherScaredPos = heatherScaredReq.genReq.positivePrompt.toLowerCase();
    assert.ok(heatherScaredPos.includes("scared expression"), "Estado assustada deve usar expressão do estado");
    assert.ok(!heatherScaredPos.includes("warm devoted smile"), "Estado assustada deve substituir expressão padrão");
    // Negativo contextual em Portrait: bloqueia 2girls, NÃO bloqueia scenery/furniture/complex background
    const portraitNegLower = heatherScaredReq.genReq.negativePrompt.toLowerCase();
    assert.ok(portraitNegLower.includes("2girls"), "Portrait deve bloquear 2girls");
    assert.ok(!portraitNegLower.includes("complex background"), "Portrait NÃO deve bloquear complex background");
    assert.ok(!portraitNegLower.includes("scenery"), "Portrait NÃO deve bloquear scenery");

    // 5.3 Caso Real 2: Gwen (calm composed expression + composed expression + 1girl repetido + ordem canônica + negativo Sprite)
    await store.syncProjectEntities("dark-ages-chronicle", {
      characters: [
        {
          id: "gwen",
          name: "Gwen",
          genderPresentation: "female",
          identityTags: ["gwen", "1girl", "adult woman"],
          faceTags: ["bright green eyes", "green eyes", "short dark hair", "calm composed expression"],
          bodyTags: ["1girl", "athletic build"],
          outfits: [{ id: "default", name: "Armadura Leve", tags: ["leather armor"] }],
          states: [{ id: "normal", label: "Normal", expressionTags: ["composed expression", "calm gaze"] }]
        }
      ]
    });
    const gwenSpriteReq = await promptRunner.buildGenerationRequestForProject(
      heatherProject,
      { targetType: "character", entityId: "gwen", outfitId: "default", stateId: "normal", mode: "sprite" },
      "sprite",
      buildCharacterSlotKey("sprite", "default", "normal")
    );
    const gwenPos = gwenSpriteReq.genReq.positivePrompt.toLowerCase();
    assert.equal(gwenPos.split("1girl").length - 1, 1, "Gwen não pode repetir 1girl");
    assert.ok(gwenPos.includes("bright green eyes"), "Gwen deve manter bright green eyes");
    assert.equal(gwenPos.split("green eyes").length - 1, 1, "Gwen não pode repetir green eyes");
    assert.ok(gwenPos.includes("calm composed expression"), "Gwen deve manter calm composed expression");
    assert.equal(gwenPos.split("composed expression").length - 1, 1, "Gwen não pode duplicar composed expression");
    // Ordem Canônica: nome/identidade da personagem ("gwen") vem ANTES do enquadramento ("full body") e da roupa ("leather armor")
    assert.ok(
      gwenPos.indexOf("gwen") > -1 && gwenPos.indexOf("gwen") < gwenPos.indexOf("full body"),
      "Ordem canônica: identidade/nome da personagem deve vir antes de full body"
    );
    assert.ok(
      gwenPos.indexOf("full body") < gwenPos.indexOf("leather armor"),
      "Ordem canônica: enquadramento deve vir antes da roupa"
    );
    // Negativo contextual em Sprite: contém 2girls e complex background
    const gwenNeg = gwenSpriteReq.genReq.negativePrompt.toLowerCase();
    assert.ok(gwenNeg.includes("2girls"), "Sprite deve bloquear 2girls no negativo contextual");
    assert.ok(gwenNeg.includes("complex background"), "Sprite deve bloquear complex background no negativo contextual");

    // 5.4 Caso Real 3: stage_multi (Cena Dupla) -> negativo REMOVE 2girls/multiple girls e positivo REMOVE solo
    await store.syncProjectEntities("dark-ages-chronicle", {
      storyScenes: [
        {
          id: "encontro_heather_gwen",
          title: "Encontro de Heather e Gwen",
          category: "interacao",
          participantIds: ["heather_poe", "gwen"],
          roomId: "salao_trono",
          poseTags: ["2girls", "solo", "standing", "conversation"],
          contextTags: ["candlelight"],
          recommendedMode: "stage_multi"
        }
      ]
    });
    const multiStoryReq = await promptRunner.buildGenerationRequestForProject(
      heatherProject,
      { targetType: "story_scene", entityId: "encontro_heather_gwen", mode: "stage_multi" },
      "stage_multi",
      "stage_multi__main"
    );
    const multiPosLower = multiStoryReq.genReq.positivePrompt.toLowerCase();
    const multiNegLower = multiStoryReq.genReq.negativePrompt.toLowerCase();
    assert.equal(multiStoryReq.genReq.workMode, "stage2d", "stage_multi com 2 participantes deve usar stage2d");
    assert.ok(!/\bsolo\b/.test(multiPosLower), "stage_multi NUNCA deve incluir 'solo' no positivo");
    assert.ok(!/\b2girls\b/.test(multiNegLower), "stage_multi DEVE remover '2girls' do negativo mesmo vindo do StyleProfile");
    assert.ok(!/\bmultiple girls\b/.test(multiNegLower), "stage_multi DEVE remover 'multiple girls' do negativo");

    // 5.5 Estúdio Livre (compilePrompts) + detectCommonTagTypos
    const freeCompiled = compilePrompts({
      style: mockStyle,
      poseAndExpression: "2girls, solo, calm composed expression, composed expression",
      extraPositive: "1girl, bright green eyes, green eyes",
      extraNegative: "(2girls, multiple girls, bad hands:1.2)",
      workMode: "stage2d"
    });
    assert.ok(!/\bsolo\b/i.test(freeCompiled.positive), "Estúdio Livre stage2d remove 'solo' quando há 2girls");
    assert.ok(!/\b2girls\b/i.test(freeCompiled.negative), "Estúdio Livre stage2d remove '2girls' de grupos ponderados no negativo");
    assert.ok(/\bbad hands\b/i.test(freeCompiled.negative), "Estúdio Livre stage2d preserva 'bad hands' dentro do grupo ponderado");
    assert.ok(detectCommonTagTypos(["1gril", "expresion"]).length === 2, "Deve detectar typos comuns na UI");

    console.log("[PASS] V1.3.4: Higiene Semântica (Heather Poe, Gwen, stage_multi), Ordem Canônica, Precedência de Expressão e Negativo Contextual OK.");

    // Testa proteção por authToken opcional
    await server.restart({
      enabled: true,
      host: "127.0.0.1",
      port: testPort,
      authToken: "segredo-local-130",
      autoStart: true
    });
    const unauthRes = await fetch(`${base}/api/v1/health`);
    assert.equal(unauthRes.status, 401);
    const authRes = await fetch(`${base}/api/v1/health`, {
      headers: { Authorization: "Bearer segredo-local-130" }
    });
    assert.equal(authRes.status, 200);

    await server.stop();
    console.log("[PASS] StudioBridgeServer: REST (health/register/sync/catalog/resolve/files), WebSocket (/ws) e Auth Bearer OK.");
  } finally {
    await fsp.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
  }
}

runTests().catch((err) => {
  console.error("[FAIL] Teste da Studio Bridge API falhou:", err);
  process.exit(1);
});
