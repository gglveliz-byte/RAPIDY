if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .then(function (registration) { return registration.update(); })
    .catch(function (error) {
      console.warn("No se pudo registrar el service worker", error && error.name ? error.name : "");
    });
}
