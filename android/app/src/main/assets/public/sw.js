/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "581a58d056ad23f530c38f4914482076"
  }, {
    "url": "pwa-512x512.png",
    "revision": "6fe72e9d59a0179a1382c4749e429f15"
  }, {
    "url": "pwa-192x192.png",
    "revision": "fc7045319218e121e8a484ed4993add4"
  }, {
    "url": "index.html",
    "revision": "a65ad3d2b402a86f08ca6b6f65f2281d"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "69177ee73725017581adb8f679d0ad9c"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/index-C0zztF8s.js",
    "revision": null
  }, {
    "url": "assets/index-BoV7IpcM.css",
    "revision": null
  }, {
    "url": "assets/entitySuggestions-B-46JkiP.js",
    "revision": null
  }, {
    "url": "assets/SettingsView-Czn8K9rZ.js",
    "revision": null
  }, {
    "url": "assets/SalesView-CprQyE8t.js",
    "revision": null
  }, {
    "url": "assets/PumicePurchaseView-Dymo54GK.js",
    "revision": null
  }, {
    "url": "assets/ProformaInvoicesView-Bo1u09Jh.js",
    "revision": null
  }, {
    "url": "assets/ProductionView-BO3Ewpie.js",
    "revision": null
  }, {
    "url": "assets/PriceCalculatorView-D7Ww0V7t.js",
    "revision": null
  }, {
    "url": "assets/Pagination-BWHf_XTu.js",
    "revision": null
  }, {
    "url": "assets/PageHeader-DzEtcpaz.js",
    "revision": null
  }, {
    "url": "assets/OrdersManagementView-Dv42RzRY.js",
    "revision": null
  }, {
    "url": "assets/OfficialLettersView-Bc5sSoQa.js",
    "revision": null
  }, {
    "url": "assets/MaterialStockView-D1LlKIob.js",
    "revision": null
  }, {
    "url": "assets/MaterialPurchaseView-nYqcSzt1.js",
    "revision": null
  }, {
    "url": "assets/MachinesView-C3Si5dbC.js",
    "revision": null
  }, {
    "url": "assets/LabourPayrollView-ByXl2f3t.js",
    "revision": null
  }, {
    "url": "assets/HcbStockView-nbWuspKN.js",
    "revision": null
  }, {
    "url": "assets/FinancialSummaryView-CawCuNSA.js",
    "revision": null
  }, {
    "url": "assets/ExpensesView-D_VooDbV.js",
    "revision": null
  }, {
    "url": "assets/EmptyState-SliU6WVX.js",
    "revision": null
  }, {
    "url": "assets/DispatchesView--acLjEyY.js",
    "revision": null
  }, {
    "url": "assets/CustomersView-8y8sgODy.js",
    "revision": null
  }, {
    "url": "assets/ConfirmDialog-CIhEND_w.js",
    "revision": null
  }, {
    "url": "assets/CementOtherUseView-UtM6ZoQv.js",
    "revision": null
  }, {
    "url": "assets/Button-Ci2CYA9J.js",
    "revision": null
  }, {
    "url": "assets/Badge-Del1HBDV.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "69177ee73725017581adb8f679d0ad9c"
  }, {
    "url": "pwa-192x192.png",
    "revision": "fc7045319218e121e8a484ed4993add4"
  }, {
    "url": "pwa-512x512.png",
    "revision": "6fe72e9d59a0179a1382c4749e429f15"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "581a58d056ad23f530c38f4914482076"
  }, {
    "url": "manifest.webmanifest",
    "revision": "738e1eca3ea76af16eca482cb244f745"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html")));

}));
