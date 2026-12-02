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
    "revision": "df3bf761172f23dda687bba793bfadac"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "69177ee73725017581adb8f679d0ad9c"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/index-ifoP6l8p.js",
    "revision": null
  }, {
    "url": "assets/index-BYvSn6mr.css",
    "revision": null
  }, {
    "url": "assets/entitySuggestions-CSlmmNPw.js",
    "revision": null
  }, {
    "url": "assets/SettingsView-BO1Om9oo.js",
    "revision": null
  }, {
    "url": "assets/SalesView-g4NFmseO.js",
    "revision": null
  }, {
    "url": "assets/PumicePurchaseView-BGNHBtXH.js",
    "revision": null
  }, {
    "url": "assets/ProformaInvoicesView-BDNVteXq.js",
    "revision": null
  }, {
    "url": "assets/ProductionView-ChBkGArp.js",
    "revision": null
  }, {
    "url": "assets/Pagination-zvsX_wZA.js",
    "revision": null
  }, {
    "url": "assets/PageHeader-D_VLlr-e.js",
    "revision": null
  }, {
    "url": "assets/OrdersManagementView-BCe7XeCn.js",
    "revision": null
  }, {
    "url": "assets/OfficialLettersView-CdY-REhp.js",
    "revision": null
  }, {
    "url": "assets/MaterialStockView-CPVNCgUs.js",
    "revision": null
  }, {
    "url": "assets/MaterialPurchaseView-DGRPeHus.js",
    "revision": null
  }, {
    "url": "assets/MachinesView-BaNOXmN5.js",
    "revision": null
  }, {
    "url": "assets/LabourPayrollView-DN2VZtdj.js",
    "revision": null
  }, {
    "url": "assets/HcbStockView-BgGwzQ43.js",
    "revision": null
  }, {
    "url": "assets/FinancialSummaryView-DuFU8EwU.js",
    "revision": null
  }, {
    "url": "assets/ExpensesView-CFZzi9SX.js",
    "revision": null
  }, {
    "url": "assets/EmptyState-BqpjMpr6.js",
    "revision": null
  }, {
    "url": "assets/DispatchesView-C8UfHhup.js",
    "revision": null
  }, {
    "url": "assets/DataContext-CXjxyZAo.js",
    "revision": null
  }, {
    "url": "assets/CustomersView-D3mV0fgp.js",
    "revision": null
  }, {
    "url": "assets/ConfirmDialog-Bxb_TF2B.js",
    "revision": null
  }, {
    "url": "assets/CementOtherUseView-DjdWDdf1.js",
    "revision": null
  }, {
    "url": "assets/Button-BoTyxDEp.js",
    "revision": null
  }, {
    "url": "assets/Badge--cvm2wtf.js",
    "revision": null
  }, {
    "url": "assets/AutocompleteInput-BSKS8wi9.js",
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
