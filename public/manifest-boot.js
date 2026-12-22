(function () {
  var path = window.location.pathname;
  var isPartners =
    path.indexOf("/admin") === 0 ||
    path.indexOf("/driver") === 0 ||
    path === "/commerce" ||
    path.indexOf("/commerce/") === 0 ||
    path === "/login" ||
    path === "/socios" ||
    path === "/descargar-socios" ||
    path.indexOf("/socios/") === 0;

  var link = document.createElement("link");
  link.rel = "manifest";
  link.href = isPartners ? "/manifest-partners.json" : "/manifest.json";
  document.head.appendChild(link);
})();
