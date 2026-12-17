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
    "revision": "47b2c4970c4af9291ced5628bd0325bf"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "69177ee73725017581adb8f679d0ad9c"
  }, {
    "url": "assets/priceChange-B_bfDALp.js",
    "revision": null
  }, {
    "url": "assets/index-wKo8L5vY.js",
    "revision": null
  }, {
    "url": "assets/index-4gwq39Fm.css",
    "revision": null
  }, {
    "url": "assets/entitySuggestions-Cv8RO1gC.js",
    "revision": null
  }, {
    "url": "assets/bankStatement-D6_tPtaB.js",
    "revision": null
  }, {
    "url": "assets/TaxLedgerView-BHk_m0PQ.js",
    "revision": null
  }, {
    "url": "assets/SettingsView-1FKhB3KY.js",
    "revision": null
  }, {
    "url": "assets/SalesView-DcfvoUw7.js",
    "revision": null
  }, {
    "url": "assets/PumicePurchaseView-6gdG7m-a.js",
    "revision": null
  }, {
    "url": "assets/ProformaInvoicesView-CorxbE9P.js",
    "revision": null
  }, {
    "url": "assets/ProductionView-lhpKwUp4.js",
    "revision": null
  }, {
    "url": "assets/PriceCalculatorView-Cz0r7XSM.js",
    "revision": null
  }, {
    "url": "assets/PaymentMethodSelect-rpKS5Ahi.js",
    "revision": null
  }, {
    "url": "assets/Pagination-l46ttJAE.js",
    "revision": null
  }, {
    "url": "assets/PageHeader-Cicn9J7l.js",
    "revision": null
  }, {
    "url": "assets/OrdersManagementView-B3us5Twf.js",
    "revision": null
  }, {
    "url": "assets/OfficialLettersView-Bm0uzrIn.js",
    "revision": null
  }, {
    "url": "assets/MaterialStockView-BhhTrRrm.js",
    "revision": null
  }, {
    "url": "assets/MaterialPurchaseView-v7pbsWce.js",
    "revision": null
  }, {
    "url": "assets/MachinesView-BCDtbbY_.js",
    "revision": null
  }, {
    "url": "assets/LabourPayrollView-CCJg4Cy8.js",
    "revision": null
  }, {
    "url": "assets/HcbStockView-Cjj9F8H_.js",
    "revision": null
  }, {
    "url": "assets/FinancialSummaryView-DSnArPta.js",
    "revision": null
  }, {
    "url": "assets/ExpensesView-Cz_x_jyc.js",
    "revision": null
  }, {
    "url": "assets/EmptyState-Cx5kdWzg.js",
    "revision": null
  }, {
    "url": "assets/DispatchesView-CJv6wnBx.js",
    "revision": null
  }, {
    "url": "assets/CustomersView-BAFahhMF.js",
    "revision": null
  }, {
    "url": "assets/ConvertToTaxSaleModal-B4KK4P4A.js",
    "revision": null
  }, {
    "url": "assets/ConfirmDialog-BDvHs3n6.js",
    "revision": null
  }, {
    "url": "assets/CementOtherUseView-xRDMmoK3.js",
    "revision": null
  }, {
    "url": "assets/Button-D9nwrwJ5.js",
    "revision": null
  }, {
    "url": "assets/Badge-Bbp5AsfM.js",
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
