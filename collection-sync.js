(function initCollectionSync() {
  const endpoint = "/api/collection";
  let saveTimer = null;
  let pendingCollection = null;
  let lastRemoteFingerprint = "";
  let pollInFlight = false;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function timestamp(value) {
    const time = Date.parse(value || "");
    return Number.isFinite(time) ? time : 0;
  }

  function mergeCollections(localCollection, remoteCollection) {
    const local = localCollection || { version: 1, updatedAt: null, cars: {} };
    const remote = remoteCollection || { version: 1, updatedAt: null, cars: {} };
    const cars = {};
    const ids = new Set([
      ...Object.keys(local.cars || {}),
      ...Object.keys(remote.cars || {})
    ]);

    ids.forEach(id => {
      const localCar = local.cars?.[id];
      const remoteCar = remote.cars?.[id];
      if (!localCar) {
        cars[id] = clone(remoteCar);
        return;
      }
      if (!remoteCar) {
        cars[id] = clone(localCar);
        return;
      }
      const localTime = timestamp(localCar.modifiedAt || local.updatedAt);
      const remoteTime = timestamp(remoteCar.modifiedAt || remote.updatedAt);
      cars[id] = clone(remoteTime > localTime ? remoteCar : localCar);
    });

    const localUpdated = timestamp(local.updatedAt);
    const remoteUpdated = timestamp(remote.updatedAt);
    return {
      version: Math.max(Number(local.version) || 1, Number(remote.version) || 1),
      updatedAt: remoteUpdated > localUpdated ? remote.updatedAt : local.updatedAt,
      cars
    };
  }

  function emit(status, message) {
    window.dispatchEvent(new CustomEvent("fh6:collection-sync", {
      detail: { status, message }
    }));
  }

  async function loadRemote() {
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      if (!response.ok) return null;
      const value = await response.json();
      lastRemoteFingerprint = JSON.stringify(value);
      emit("available", "已连接共享收藏。");
      return value;
    } catch {
      return null;
    }
  }

  async function saveRemote(collection) {
    emit("syncing", "正在同步收藏...");
    const response = await fetch(endpoint, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(collection)
    });
    if (!response.ok) throw new Error(`共享保存失败：${response.status}`);
    const value = await response.json();
    lastRemoteFingerprint = JSON.stringify(value);
    emit("synced", "收藏已同步到其他设备。");
    return value;
  }

  function queueSave(collection, delay = 500) {
    pendingCollection = clone(collection);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const value = pendingCollection;
      pendingCollection = null;
      try {
        await saveRemote(value);
      } catch (error) {
        console.warn("collection shared sync failed:", error);
        emit("error", "共享同步暂时失败，已保存在当前设备。");
      }
    }, delay);
  }

  async function pollRemote() {
    if (pollInFlight || document.visibilityState === "hidden") return;
    pollInFlight = true;
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      if (!response.ok) return;
      const value = await response.json();
      const fingerprint = JSON.stringify(value);
      if (lastRemoteFingerprint && fingerprint !== lastRemoteFingerprint) {
        window.dispatchEvent(new CustomEvent("fh6:collection-remote", {
          detail: { collection: value }
        }));
      }
      lastRemoteFingerprint = fingerprint;
    } catch {
      // The regular save status reports connection errors; background polling stays quiet.
    } finally {
      pollInFlight = false;
    }
  }

  window.setInterval(pollRemote, 2500);
  window.addEventListener("online", pollRemote);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") pollRemote();
  });

  window.fh6CollectionSync = {
    loadRemote,
    saveRemote,
    queueSave,
    pollRemote,
    mergeCollections
  };
})();
