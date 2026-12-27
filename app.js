
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  deleteUser
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  runTransaction,
  enableIndexedDbPersistence
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  BarcodeFormat,
  DecodeHintType
} from "https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/+esm";


// FIREBASE CONFIG

const firebaseConfig = {
  apiKey: "AIzaSyDGV8Hcmj8bFheKxSUeTctDASR78-SBeLA",
  authDomain: "rait-management-b9280.firebaseapp.com",
  projectId: "rait-management-b9280",
  storageBucket: "rait-management-b9280.firebasestorage.app",
  messagingSenderId: "53990533251",
  appId: "1:53990533251:web:0f546f678df127397b13b6"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

enableIndexedDbPersistence(db).catch(() => {});


// HELPERS

const $ = id => document.getElementById(id);

const show = id => $(id)?.classList.remove("hidden");
const hide = id => $(id)?.classList.add("hidden");


let noticeTimer = null;
let noticeHideTimer = null;

function notice(msg, kind = "") {
  const noticeBox = $("notice");

  if (!noticeBox) {
    console.log(msg);
    return;
  }

  clearTimeout(noticeTimer);
  clearTimeout(noticeHideTimer);

  noticeBox.textContent = msg;
  noticeBox.className = "status toast " + kind;

  noticeBox.style.animation = "none";
  noticeBox.classList.remove("hidden");

  void noticeBox.offsetWidth;

  noticeBox.style.animation = "toastSlideIn 0.3s ease-out";

  noticeTimer = setTimeout(() => {
    noticeBox.style.animation = "toastSlideOut 0.3s ease-in forwards";

    noticeHideTimer = setTimeout(() => {
      noticeBox.classList.add("hidden");
      noticeBox.style.animation = "";
    }, 300);

  }, 2700);
}


function val(id) {
  return $(id)?.value ?? "";
}

function num(id) {
  return Number(val(id) || 0);
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function money(n) {
  return "৳" + Number(n || 0).toLocaleString("en-BD");
}

function today() {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 10);
}

function friendly(e) {
  return ({
    "auth/invalid-credential":
      "ইমেইল বা পাসওয়ার্ড সঠিক নয়।",
    "auth/email-already-in-use":
      "এই ইমেইলে অ্যাকাউন্ট আগে থেকেই আছে।",
    "auth/weak-password":
      "পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।",
    "permission-denied":
      "Firestore Rules অনুমতি দেয়নি।",
    "unavailable":
      "ইন্টারনেট সংযোগ পরীক্ষা করো।"
  })[e.code] || e.message || String(e);
}


// GLOBAL DATA

let currentUser = null;
let profile = null;

let products = [];
let sales = [];
let restocks = [];
let members = [];
let shops = [];
let editingShopId = null;
let selectedShopPhotoURL = "";
let activeShopId = null;
let saleDraftItems = [];

const perms = p =>
  profile?.role === "owner" ||
  profile?.permissions?.[p] === true;


// DEFAULT DATES

if ($("sDate")) $("sDate").value = today();
if ($("rDate")) $("rDate").value = today();


// LOGIN

$("loginBtn")?.addEventListener("click", async () => {
  try {
    await signInWithEmailAndPassword(
      auth,
      val("loginEmail").trim(),
      val("loginPass")
    );
  } catch (e) {
    notice(friendly(e), "bad");
  }
});


// REGISTRATION

$("registerBtn")?.addEventListener("click", async () => {
  const name = val("regName").trim();
  const username = val("regUsername").trim().toLowerCase();
  const email = val("regEmail").trim();
  const pass = val("regPass");

  if (!name || !username || !email || pass.length < 6) {
    return notice(
      "নাম, Username, Email ও কমপক্ষে ৬ অক্ষরের Password দাও।",
      "bad"
    );
  }

  if (!/^[a-z0-9_]{3,30}$/.test(username)) {
    return notice(
      "Username ৩-৩০ অক্ষরের হতে হবে। শুধু ইংরেজি ছোট হাতের অক্ষর, সংখ্যা ও underscore (_) ব্যবহার করো।",
      "bad"
    );
  }

  let newUser = null;

  try {
    const cred = await createUserWithEmailAndPassword(
      auth,
      email,
      pass
    );

    newUser = cred.user;

    const usernameRef = doc(db, "usernameClaims", username);

    const requestRef = doc(
      db,
      "registrationRequests",
      cred.user.uid
    );

    await runTransaction(db, async transaction => {
      const usernameSnap = await transaction.get(usernameRef);

      if (usernameSnap.exists()) {
        throw new Error(
          "এই Username ইতিমধ্যে ব্যবহৃত হচ্ছে। অন্য Username দাও।"
        );
      }

      transaction.set(usernameRef, {
        uid: cred.user.uid,
        username,
        createdAt: serverTimestamp()
      });

      transaction.set(requestRef, {
        uid: cred.user.uid,
        name,
        username,
        email,
        status: "pending",
        createdAt: serverTimestamp()
      });
    });

    newUser = null;

    notice(
      "Registration request পাঠানো হয়েছে। Admin Approval-এর জন্য অপেক্ষা করো।",
      "good"
    );

  } catch (e) {
    console.error("Registration failed:", e);

    if (newUser) {
      try {
        await deleteUser(newUser);
      } catch (deleteError) {
        console.error(
          "Temporary account cleanup failed:",
          deleteError
        );
      }
    }

    notice(
  `Error Code: ${e.code || "unknown"} | ${e.message || e}`,
  "bad"
);
  }
});

// LOGOUT

$("logoutBtn")?.addEventListener("click", () => signOut(auth));
$("pendingLogout")?.addEventListener("click", () => signOut(auth));


// PROFILE MENU

$("profileMenuBtn")?.addEventListener("click", (e) => {
  e.stopPropagation();
  $("profileMenu")?.classList.toggle("hidden");
});

// CLOSE MENU WHEN CLICKING OUTSIDE

document.addEventListener("click", (e) => {
  if (!e.target.closest(".profile-menu-wrap")) {
    hide("profileMenu");
  }
});


// OWNER PROFILE / AUTH STATE


onAuthStateChanged(auth, async user => {
  currentUser = user;
  profile = null;

  hide("authView");
  hide("pendingView");
  hide("appView");

  if (!user) {
    show("authView");
    return;
  }

  try {
    const userRef = doc(db, "users", user.uid);
    const requestRef = doc(
      db,
      "registrationRequests",
      user.uid
    );

    const snap = await getDoc(userRef);

    const diagnostic = {
      signedInUid: user.uid,
      email: user.email,
      profileDocumentExists: snap.exists(),
      profileDocumentId: user.uid
    };

    console.info("Rait profile check:", diagnostic);

    // PROFILE NOT FOUND
    if (!snap.exists()) {

      let requestSnap = null;

      // Registration transaction may still be processing.
      for (let attempt = 0; attempt < 5; attempt++) {
        requestSnap = await getDoc(requestRef);

        if (requestSnap.exists()) {
          break;
        }

        await new Promise(resolve =>
          setTimeout(resolve, 700)
        );
      }

      if (requestSnap && requestSnap.exists()) {
        const request = requestSnap.data();

        console.info(
          "Rait registration status:",
          request.status
        );

        show("pendingView");

        if (request.status === "rejected") {
          notice(
            "তোমার Registration Request প্রত্যাখ্যান করা হয়েছে। Owner-এর সঙ্গে যোগাযোগ করো।",
            "bad"
          );
        }

        return;
      }

      console.error(
        "Profile and registration request both missing:",
        diagnostic
      );

      show("pendingView");

      notice(
        "Profile ও Registration Request পাওয়া যায়নি। UID: " + user.uid,
        "bad"
      );

      return;
    }

    // PROFILE FOUND
    profile = snap.data();
  
    // LOAD MY PROFILE DATA

$("profileName").value = profile.name || "";

$("profileUsername").value =
  profile.username || "";

$("profileEmail").value =
  profile.email || user.email || "";

$("profilePhone").value =
  profile.phone || "";

$("profilePosition").value =
  profile.position || "";

$("profileRole").value =
  profile.role === "owner"
    ? "Owner / Super Admin"
    : "Approved Staff";

// MY PROFILE PHOTO

if (profile.photoURL) {
  $("myProfilePhoto").src = profile.photoURL;
  $("myProfilePhoto").classList.remove("hidden");
  $("myProfilePhotoFallback").classList.add("hidden");
} else {
  $("myProfilePhoto").classList.add("hidden");
  $("myProfilePhotoFallback").classList.remove("hidden");
}

    diagnostic.role = profile.role;
    diagnostic.active = profile.active;
    diagnostic.activeType = typeof profile.active;
    diagnostic.permissionsExists = !!profile.permissions;

    console.info("Rait profile values:", diagnostic);

    if (profile.active !== true) {
      show("pendingView");

      notice(
        `Approval সমস্যা: active=${String(profile.active)}, role=${String(profile.role)}, UID: ${user.uid}`,
        "bad"
      );

      return;
    }

    if (!$("welcome") || !$("roleText")) {
      throw new Error(
        "index.html-এ welcome অথবা roleText পাওয়া যায়নি।"
      );
    }

$("welcome").textContent = profile.name || user.email;

$("headerUsername").textContent =
  "@" + (profile.username || "Username not set");

$("roleText").textContent =
  profile.role === "owner" ? "Owner / Super Admin" : "Approved Staff";

if (profile.photoURL) {
  $("headerPhoto").src = profile.photoURL;
  $("headerPhoto").classList.remove("hidden");
  $("headerPhotoFallback").classList.add("hidden");
} else {
  $("headerPhoto").classList.add("hidden");
  $("headerPhotoFallback").classList.remove("hidden");
}

    updateStockActionVisibility();
    show("appView");

    if (profile.role === "owner") {
  show("usersTab");
} else {
  hide("usersTab");
}

hide("usersPanel");
show("homePanel");

    await refreshAll();

  } catch (e) {
    console.error("Profile load failed:", e);

    show("pendingView");

    notice(
      `Profile Error: ${e.code || "unknown"} | ${e.message || e}`,
      "bad"
    );
  }
});



// ==========================================
// MY PROFILE: SAVE NAME AND PHONE
// ==========================================

$("saveProfileBtn").addEventListener("click", async () => {

  if (!currentUser || !profile) return;

  const name = $("profileName").value.trim();
  const phone = $("profilePhone").value.trim();

  if (!name) {
    return notice("নাম লিখুন।", "bad");
  }

  try {

    await updateDoc(
      doc(db, "users", currentUser.uid),
      {
        name: name,
        phone: phone,
        updatedAt: serverTimestamp()
      }
    );

    profile.name = name;
    profile.phone = phone;

    $("welcome").textContent = name;

    notice("Profile সফলভাবে Update হয়েছে।", "good");

  } catch (e) {
    console.error("Profile update failed:", e);
    notice(friendly(e), "bad");
  }

});


// ==========================================
// MY PROFILE: CLOUDINARY PHOTO UPLOAD
// ==========================================

$("profilePhotoInput").addEventListener("change", async () => {

  if (!currentUser || !profile) return;

  const file = $("profilePhotoInput").files[0];

  if (!file) return;

  if (!file.type.startsWith("image/")) {
    return notice("শুধু Image Upload করা যাবে।", "bad");
  }

  if (file.size > 5 * 1024 * 1024) {
    return notice("ছবির সাইজ 5 MB-এর কম হতে হবে।", "bad");
  }

  try {

    notice("ছবি Upload হচ্ছে...", "good");

    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", "rait_profile_photos");

    const response = await fetch(
      "https://api.cloudinary.com/v1_1/ijf3buns/image/upload",
      {
        method: "POST",
        body: formData
      }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error?.message || "Cloudinary Upload failed");
    }

    const photoURL = result.secure_url;

    await updateDoc(
      doc(db, "users", currentUser.uid),
      {
        photoURL: photoURL,
        updatedAt: serverTimestamp()
      }
    );

    profile.photoURL = photoURL;

    $("myProfilePhoto").src = photoURL;
    $("myProfilePhoto").classList.remove("hidden");
    $("myProfilePhotoFallback").classList.add("hidden");

    $("headerPhoto").src = photoURL;
    $("headerPhoto").classList.remove("hidden");
    $("headerPhotoFallback").classList.add("hidden");

    notice("Profile Photo সফলভাবে Update হয়েছে।", "good");

  } catch (e) {
    console.error("Profile photo upload failed:", e);
    notice("Photo Upload Error: " + e.message, "bad");
  }

  $("profilePhotoInput").value = "";

});
    


// TAB NAVIGATION

(() => {

  const bottomNavButtons =
    document.querySelectorAll(".bottom-nav [data-tab]");

  const moreNavBtn = $("moreNavBtn");
  const moreMenu = $("moreMenu");

  function closeMoreMenu() {
    moreMenu?.classList.add("hidden");
    moreNavBtn?.setAttribute("aria-expanded", "false");
  }

  // Main and More menu navigation
  bottomNavButtons.forEach(b => {

    b.addEventListener("click", () => {

      // Only Owner can access User Approval
      if (
        b.dataset.tab === "usersPanel" &&
        profile?.role !== "owner"
      ) {
        hide("usersPanel");
        closeMoreMenu();
        return;
      }


// Hide all panels
[
  "homePanel",
  "salesPanel",
  "stockPanel",
  "reportsPanel",
  "analysisPanel",
  "myProfilePanel",
  "membersPanel",
  "usersPanel",
  "productsGalleryPanel",
  "barcodeScannerPanel",
  "productDetailsPanel",
  "shopsPanel"
].forEach(hide);


      // Show selected panel
      show(b.dataset.tab);

      if (b.dataset.tab === "stockPanel") {
  showStockView("stockMainView");
      }

      // Update active navigation
      document.querySelectorAll(".nav-item")
        .forEach(item => item.classList.remove("active"));

      if (b.closest(".more-menu")) {
        moreNavBtn?.classList.add("active");
      } else {
        b.classList.add("active");
      }

      // Close More menu after selection
      closeMoreMenu();

    });

  });

  // More menu open / close
  moreNavBtn?.addEventListener("click", () => {

    const isOpen = !moreMenu?.classList.contains("hidden");

    if (isOpen) {
      closeMoreMenu();
    } else {
      moreMenu?.classList.remove("hidden");
      moreNavBtn.setAttribute("aria-expanded", "true");
    }

  });

  // Close menu when clicking outside
  document.addEventListener("click", event => {

    if (!event.target.closest("#bottomNav")) {
      closeMoreMenu();
    }

  });

  // Close menu with Escape key
  document.addEventListener("keydown", event => {

    if (event.key === "Escape") {
      closeMoreMenu();
    }

  });

})();

// HOME DASHBOARD NAVIGATION

$("openStockFromHome")?.addEventListener("click", () => {
  document.querySelector('[data-tab="stockPanel"]')?.click();
});

$("openReportsFromHome")?.addEventListener("click", () => {
  document.querySelector('[data-tab="reportsPanel"]')?.click();
});

$("openAnalysisFromHome")?.addEventListener("click", () => {

  [
    "homePanel",
    "salesPanel",
    "stockPanel",
    "reportsPanel",
    "analysisPanel",
    "myProfilePanel",
    "membersPanel",
    "usersPanel",
    "productsGalleryPanel",
    "barcodeScannerPanel",
    "productDetailsPanel"
  ].forEach(hide);

  show("analysisPanel");

});


$("openLowStockFromHome")?.addEventListener("click", () => {
  document.querySelector('[data-tab="stockPanel"]')?.click();
});


$("openShopsFromHome")?.addEventListener("click", () => {
  if (!perms("salesRead")) {
    return notice("Shop দেখার Permission নেই।", "bad");
  }

  [
    "homePanel",
    "salesPanel",
    "stockPanel",
    "reportsPanel",
    "analysisPanel",
    "myProfilePanel",
    "membersPanel",
    "usersPanel",
    "productsGalleryPanel",
    "barcodeScannerPanel",
    "productDetailsPanel"
  ].forEach(hide);

  show("shopsPanel");
});



// STOCK MANAGEMENT SUB-PAGE NAVIGATION

function showStockView(viewId) {
  hide("stockMainView");
  hide("addProductView");
  hide("restockView");

  show(viewId);
}

$("openAddProductView")?.addEventListener("click", () => {
  if (!perms("stockCreate")) {
    return notice("Stock create permission নেই।", "bad");
  }

  showStockView("addProductView");
});

$("openRestockView")?.addEventListener("click", () => {
  if (!perms("stockCreate")) {
    return notice("Restock permission নেই।", "bad");
  }

  showStockView("restockView");
});

$("backFromAddProduct")?.addEventListener("click", () => {
  showStockView("stockMainView");
});

$("backFromRestock")?.addEventListener("click", () => {
  showStockView("stockMainView");
});

// Show only permitted stock actions
function updateStockActionVisibility() {
  const canCreate = perms("stockCreate");

  if ($("openAddProductView")) {
    $("openAddProductView").classList.toggle("hidden", !canCreate);
  }

  if ($("openRestockView")) {
    $("openRestockView").classList.toggle("hidden", !canCreate);
  }
}

updateStockActionVisibility();



// BARCODE SCANNER OPEN / CLOSE

let barcodeScannerControls = null;

function stopBarcodeScanner() {

  if (barcodeScannerControls) {
    barcodeScannerControls.stop();
    barcodeScannerControls = null;
  }

  const video = $("barcodeVideo");

  if (video?.srcObject) {
    video.srcObject.getTracks().forEach(track => track.stop());
    video.srcObject = null;
  }

}


// ==========================================
// BARCODE PRODUCT LOOKUP & DETAILS
// ==========================================

let barcodeSelectedProductId = null;
let productDetailsReturnPanel = "homePanel";

function showProductDetailsByBarcode(barcode) {

  const status = $("barcodeScannerStatus");

  
let product = null;

if (barcode && typeof barcode === "object") {
  product = products.find(p => p.id === barcode.id);
  productDetailsReturnPanel = "productsGalleryPanel";
} else {
  const matches = products.filter(
    p => String(p.barcode || "").trim() === String(barcode).trim()
  );

  if (matches.length === 0) {
    status.textContent = "Product Not Found: " + barcode;
    return;
  }

  if (matches.length > 1) {
    status.textContent =
      "এই Barcode একাধিক Product-এ পাওয়া গেছে। Firebase Data ঠিক করো।";
    return;
  }

  product = matches[0];
  productDetailsReturnPanel = "homePanel";
}

if (!product) {
  notice("Product পাওয়া যায়নি।", "bad");
  return;
}

  barcodeSelectedProductId = product.id;


const stockStatus = getStockStatus(product);
const statusBadge = $("detailStockStatus");

if (statusBadge) {
  statusBadge.textContent = stockStatus.label;

  statusBadge.style.background =
    stockStatus.key === "in" ? "#dcfce7" :
    stockStatus.key === "low" ? "#fef3c7" :
    stockStatus.key === "critical" ? "#fee2e2" :
    "#e5e7eb";

  statusBadge.style.color =
    stockStatus.key === "in" ? "#166534" :
    stockStatus.key === "low" ? "#92400e" :
    stockStatus.key === "critical" ? "#991b1b" :
    "#374151";
}

$("detailBarcodeNumber").textContent =
  product.barcode || "Not Set";
  
  

  stopBarcodeScanner();

  hide("barcodeScannerPanel");

  show("productDetailsPanel");

  $("detailProductName").textContent =
    product.name || "—";

  $("detailProductVariant").textContent =
    product.variant || "—";

  $("detailProductMrp").textContent =
    product.mrp !== undefined && product.mrp !== null
      ? "MRP: " + money(product.mrp)
      : "MRP: Not Set";

  $("detailCurrentStock").textContent =
    remaining(product).toLocaleString();

  $("detailMinimumStock").textContent =
    Number(product.minimum || 0).toLocaleString();

  // PRODUCT IMAGE

  const imageURL =
    product.imageUrl || product.imageURL || product.photoURL || "";

  const image = $("detailProductImage");
  const fallback = $("detailImageFallback");

  if (imageURL) {
    image.src = imageURL;
    image.classList.remove("hidden");
    fallback.classList.add("hidden");

    image.onerror = () => {
      image.classList.add("hidden");
      fallback.classList.remove("hidden");
    };

  } else {
    image.removeAttribute("src");
    image.classList.add("hidden");
    fallback.classList.remove("hidden");
  }

  // LAST RESTOCK

  const productRestocks = restocks
    .filter(r => r.productId === product.id)
    .sort((a, b) =>
      String(b.date || "").localeCompare(String(a.date || ""))
    );

  const lastRestock = productRestocks[0];

  $("detailLastRestockDate").textContent =
    lastRestock?.date || "—";

  $("detailLastRestockQty").textContent =
    lastRestock
      ? Number(lastRestock.quantity || 0).toLocaleString()
      : "—";

  // LIFETIME TOTAL SOLD

  const productSales = sales
    .map(sale => ({
      date: sale.date || "",
      quantity: getSaleItems(sale)
        .filter(item => item.productId === product.id)
        .reduce(
          (sum, item) => sum + Number(item.quantity || 0),
          0
        )
    }))
    .filter(item => item.quantity > 0)
    .sort((a, b) => b.date.localeCompare(a.date));

  const lifetimeSold = productSales.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  $("detailLifetimeSold").textContent =
    lifetimeSold.toLocaleString() + " Pcs";

  // RECENT 5 SALES

  $("detailRecentSales").innerHTML =
    productSales.slice(0, 5).map(item => `
      <div class="product-detail-history">
        <b>${esc(item.date || "Date unavailable")}</b>
        <div class="muted">
          Quantity: ${item.quantity.toLocaleString()} Pcs
        </div>
      </div>
    `).join("") || '<p class="muted">No Sales Data</p>';

  // RESET DATE RANGE SUMMARY

  $("detailSalesStartDate").value = "";
  $("detailSalesEndDate").value = "";

  $("detailSalesSummary").textContent =
    "Date Range Sales: —";

}

// CLOSE PRODUCT DETAILS


$("closeProductDetails")?.addEventListener("click", () => {

  hide("productDetailsPanel");
  show(productDetailsReturnPanel);

  if (productDetailsReturnPanel === "productsGalleryPanel") {
    renderProductsGallery();
  }

  barcodeSelectedProductId = null;

});


// DATE RANGE SALES SUMMARY

$("generateProductSalesSummary")?.addEventListener("click", () => {

  const productId = barcodeSelectedProductId;

  if (!productId) return;

  const startDate = val("detailSalesStartDate");
  const endDate = val("detailSalesEndDate");

  if (!startDate || !endDate || startDate > endDate) {
    return notice("সঠিক Start Date ও End Date নির্বাচন করো।", "bad");
  }

  const total = sales.reduce((sum, sale) => {

    if (
      !sale.date ||
      sale.date < startDate ||
      sale.date > endDate
    ) {
      return sum;
    }

    const quantity = getSaleItems(sale)
      .filter(item => item.productId === productId)
      .reduce(
        (total, item) => total + Number(item.quantity || 0),
        0
      );

    return sum + quantity;

  }, 0);

  $("detailSalesSummary").textContent =
    `Total Sold: ${total.toLocaleString()} Pcs`;

});
      

async function startBarcodeScanner() {

  const video = $("barcodeVideo");
  const status = $("barcodeScannerStatus");

  if (!video || !status) return;

  if (!window.ZXingBrowser?.BrowserMultiFormatReader) {
    status.textContent = "Barcode Scanner Library Load হয়নি।";
    return;
  }

  try {

    status.textContent = "Camera চালু হচ্ছে...";

    const hints = new Map();

hints.set(
  DecodeHintType.TRY_HARDER,
  true
);

hints.set(
  DecodeHintType.POSSIBLE_FORMATS,
  [
    BarcodeFormat.CODE_128,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.CODE_39,
    BarcodeFormat.CODE_93,
    BarcodeFormat.ITF,
    BarcodeFormat.CODABAR,
    BarcodeFormat.QR_CODE,
    BarcodeFormat.DATA_MATRIX,
    BarcodeFormat.PDF_417,
    BarcodeFormat.AZTEC
  ]
);

const reader =
  new window.ZXingBrowser.BrowserMultiFormatReader(hints);

    
    // MULTI-REGION BARCODE SCANNING

    const scanCanvas = document.createElement("canvas");
    const scanContext = scanCanvas.getContext("2d");

    reader.decode = function(videoElement) {

      const width = videoElement.videoWidth;
      const height = videoElement.videoHeight;

      if (!width || !height) {
        throw new Error("Camera frame not ready");
      }

      const regions = [
        [0.65, 1.00],
        [0.55, 1.00],
        [0.75, 0.75],
        [0.65, 0.65],
        [0.55, 0.55],
        [0.85, 0.85],
        [1.00, 1.00]
      ];

      let lastError;

      for (const [widthRatio, heightRatio] of regions) {

        const cropWidth = Math.floor(width * widthRatio);
        const cropHeight = Math.floor(height * heightRatio);

        const sourceX = Math.floor((width - cropWidth) / 2);
        const sourceY = Math.floor((height - cropHeight) / 2);

        scanCanvas.width = cropWidth;
        scanCanvas.height = cropHeight;

        scanContext.drawImage(
          videoElement,
          sourceX,
          sourceY,
          cropWidth,
          cropHeight,
          0,
          0,
          cropWidth,
          cropHeight
        );

        try {
          return reader.decodeFromCanvas(scanCanvas);
        } catch (error) {
          lastError = error;
        }
      }

      throw lastError || new Error("Barcode not found");
    };
      


    barcodeScannerControls =
      await reader.decodeFromVideoDevice(
        undefined,
        video,
        (result, error, controls) => {

          if (controls) {
            barcodeScannerControls = controls;
          }

          if (result) {

            const barcode = result.getText().trim();

            stopBarcodeScanner();

            status.textContent =
  "Barcode পাওয়া গেছে: " + barcode;

showProductDetailsByBarcode(barcode);

          }

        }
      );

  } catch (e) {

    console.error("Barcode camera error:", e);

    status.textContent =
      "Camera চালু করা যায়নি। Camera Permission পরীক্ষা করো।";

  }

}


// OPEN ALL PRODUCTS PAGE

$("openProductsFromHome")?.addEventListener("click", () => {

  [
    "homePanel",
    "salesPanel",
    "stockPanel",
    "reportsPanel",
    "myProfilePanel",
    "membersPanel",
    "usersPanel",
    "barcodeScannerPanel",
    "productDetailsPanel"
  ].forEach(hide);

  show("productsGalleryPanel");

  renderProductsGallery();

});


// ADD PRODUCT FROM GALLERY

$("addProductFromGallery")?.addEventListener("click", () => {

  if (!perms("stockCreate")) {
    return notice("Product Create permission নেই।", "bad");
  }

  hide("productsGalleryPanel");
  show("stockPanel");

  showStockView("addProductView");

});


$("openBarcodeScannerFromHome")?.addEventListener("click", () => {

  [
    "homePanel",
    "salesPanel",
    "stockPanel",
    "reportsPanel",
    "myProfilePanel",
    "membersPanel",
    "usersPanel",
    "shopsPanel"
  ].forEach(hide);

  show("barcodeScannerPanel");

  startBarcodeScanner();

});

$("closeBarcodeScanner")?.addEventListener("click", () => {

  stopBarcodeScanner();

  hide("barcodeScannerPanel");
  show("homePanel");

});



// ==========================================
// SHOPS MANAGEMENT
// ==========================================

function shopCodeKey(code) {
  return String(code || "").trim().toUpperCase();
}




function renderShops(search = "") {
  const box = $("shopsList");
  if (!box) return;

  const q = String(search || "").trim().toLowerCase();

  const filtered = shops.filter(s =>
    String(s.shopName || "").toLowerCase().includes(q) ||
    String(s.shopCode || "").toLowerCase().includes(q) ||
    String(s.area || "").toLowerCase().includes(q)
  );

  if ($("shopCount")) {
    $("shopCount").textContent = `${filtered.length} Shops`;
  }

  const statusClassMap = {
    "Very Important": "status-very-important",
    "Important": "status-important",
    "Average": "status-average",
    "Not Good": "status-not-good",
    "Poor": "status-poor"
  };

  box.innerHTML = filtered.map(s => `
    <div class="product-gallery-card"
      data-open-shop="${esc(s.id)}"
      style="cursor:pointer;">

      ${
        s.photoURL
          ? `<img src="${esc(s.photoURL)}"
              class="product-gallery-image"
              alt="${esc(s.shopName || "Shop")}">`
          : `<div class="product-gallery-image"
              style="display:flex;align-items:center;
              justify-content:center;background:#111;color:white;">
              SHOP
            </div>`
      }

      <div class="product-gallery-info">

        <div class="product-gallery-name">
          ${esc(s.shopName || "")}
        </div>

        <div class="product-gallery-variant">
          ${esc(s.shopCode || "")}
        </div>

        <div class="product-gallery-variant">
          ${esc(s.area || "Area not added")}
        </div>

        <div class="shop-card-badges">
          <span class="shop-type-badge">
            ${esc(s.shopType || "—")}
          </span>

          <span class="shop-status-badge ${
            statusClassMap[s.status] || "status-average"
          }">
            ${esc(s.status || "Average")}
          </span>
        </div>

      </div>
    </div>
  `).join("") ||
    `<div class="item">কোনো Shop পাওয়া যায়নি।</div>`;

  box.querySelectorAll("[data-open-shop]").forEach(card => {
    card.addEventListener("click", () => {
      openShopProfile(card.dataset.openShop);
    });
  });
}



function shopEventDate(timestamp) {
  if (!timestamp) return "Date unavailable";

  const date = timestamp.toDate
    ? timestamp.toDate()
    : new Date(timestamp);

  if (Number.isNaN(date.getTime())) return "Date unavailable";

  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}


// OPEN SHOP DETAILS
async function openShopProfile(shopId) {
  if (!perms("salesRead")) {
    return notice("Shop দেখার Permission নেই।", "bad");
  }

  const shop = shops.find(s => s.id === shopId);
  if (!shop) return notice("Shop পাওয়া যায়নি।", "bad");

  activeShopId = shopId;

  hide("shopListView");
  hide("shopFormView");
  show("shopProfileView");
  hide("shopDetailsMenu");

  $("profileShopName").textContent = shop.shopName || "Unnamed Shop";
  $("profileShopCode").textContent = "Code: " + (shop.shopCode || "—");

  $("profileShopOwner").textContent = shop.ownerName || "—";
  $("profileShopPhone").textContent = shop.phone || "—";
  $("profileShopAddress").textContent = shop.address || "—";
  $("profileShopArea").textContent = shop.area || "—";
  $("profileShopType").textContent = shop.shopType || "—";
  $("profileShopOpeningDate").textContent = shop.openingDate || "—";
  $("profileShopCreditDays").textContent =
    `${Number(shop.creditPeriodDays || 0)} Days`;
  $("profileShopStatus").textContent = shop.status || "Average";
const statusClassMap = {
  "Very Important": "status-very-important",
  "Important": "status-important",
  "Average": "status-average",
  "Not Good": "status-not-good",
  "Poor": "status-poor"
};

const statusBadge = $("profileShopStatus");

statusBadge.className = "shop-status-badge";
statusBadge.classList.add(
  statusClassMap[shop.status] || "status-average"
);

  
  if (shop.photoURL) {
    $("profileShopCover").src = shop.photoURL;
    show("profileShopCover");
    hide("profileShopNoCover");
  } else {
    $("profileShopCover").removeAttribute("src");
    hide("profileShopCover");
    show("profileShopNoCover");
  }

// SHOP SALES SUMMARY

const shopSales = sales.filter(
  s => s.shopId === shopId
);

const totalPurchase = shopSales.reduce(
  (sum, s) => sum + Number(s.delivery || 0),
  0
);

const totalOrder = shopSales.reduce(
  (sum, s) => sum + Number(s.order || 0),
  0
);

const totalDelivery = shopSales.reduce(
  (sum, s) => sum + Number(s.delivery || 0),
  0
);

const pendingDelivery = Math.max(
  0,
  totalOrder - totalDelivery
);

const currentDue = Number(shop.currentDue || 0);

$("profileShopDue").textContent = money(currentDue);
$("profileShopPurchase").textContent = money(totalPurchase);
$("profileShopPending").textContent = money(pendingDelivery);
  $("profileShopLastVisit").textContent = "Loading...";

  $("shopInteractionList").innerHTML =
    `<div class="muted">Loading history...</div>`;

  try {
    const allInteractions = await readCol("shopInteractions");

    const history = allInteractions
      .filter(item => item.shopId === shopId)
      .sort((a, b) => {
        const dateA = a.createdAt?.toMillis
          ? a.createdAt.toMillis() : 0;
        const dateB = b.createdAt?.toMillis
          ? b.createdAt.toMillis() : 0;
        return dateB - dateA;
      });

    const lastVisit = history.find(item =>
      ["shop_visit", "sales_created", "due_collected"]
        .includes(item.eventType)
    );

    $("profileShopLastVisit").textContent = lastVisit
      ? `${shopEventDate(lastVisit.createdAt)} · @${lastVisit.actorUsername || "Unknown"}`
      : "No visit recorded yet.";

    $("shopInteractionList").innerHTML =
      history.map(item => `
        <div class="product-detail-history">
          <b>${esc(item.description || "Shop Interaction")}</b>
          <div class="muted">${shopEventDate(item.createdAt)}</div>
          <div class="muted">By @${esc(item.actorUsername || "Unknown")}</div>
          ${
            item.note
              ? `<div style="margin-top:7px;">${esc(item.note)}</div>`
              : ""
          }
        </div>
      `).join("") ||
      `<div class="muted">এখনো কোনো Interaction নেই।</div>`;

  } catch (e) {
    console.error("Shop history error:", e);

    $("shopInteractionList").innerHTML =
      `<div class="status bad">${esc(friendly(e))}</div>`;

    $("profileShopLastVisit").textContent = "History unavailable.";
  }
}


// CLOSE SHOP DETAILS
$("closeShopDetails")?.addEventListener("click", () => {
  hide("shopProfileView");
  hide("shopFormView");
  show("shopListView");
});


// THREE DOT MENU
$("shopDetailsMenuBtn")?.addEventListener("click", e => {
  e.stopPropagation();
  $("shopDetailsMenu")?.classList.toggle("hidden");
});

document.addEventListener("click", e => {
  if (!e.target.closest("#shopDetailsMenu") &&
      !e.target.closest("#shopDetailsMenuBtn")) {
    hide("shopDetailsMenu");
  }
});


// EDIT SHOP
$("editProfileShop")?.addEventListener("click", () => {
  hide("shopDetailsMenu");

  if (!activeShopId) return;

  openShopForm(activeShopId);
});


// RECORD SHOP VISIT
async function recordShopVisit() {
  if (!activeShopId || !perms("salesRead")) {
    return notice("Visit করার Permission নেই।", "bad");
  }

  const note = val("shopVisitNote").trim();

  try {
    await addDoc(collection(db, "shopInteractions"), {
      shopId: activeShopId,
      eventType: "shop_visit",
      description: "Visited Shop",
      note,
      actorUid: currentUser.uid,
      actorUsername: profile?.username || "unknown",
      createdAt: serverTimestamp()
    });

    $("shopVisitNote").value = "";

    notice("Shop Visit Record হয়েছে।", "good");

    await openShopProfile(activeShopId);

  } catch (e) {
    console.error("Shop visit failed:", e);
    notice(friendly(e), "bad");
  }
}

$("visitShopBtn")?.addEventListener("click", recordShopVisit);


// OPEN SHOP FORM
function openShopForm(shopId = null) {
  if (shopId && !perms("salesEdit")) {
    return notice("Shop Edit permission নেই।", "bad");
  }

  if (!shopId && !perms("salesCreate")) {
    return notice("Shop Create permission নেই।", "bad");
  }

  editingShopId = shopId;

  const shop = shops.find(s => s.id === shopId);

  $("shopFormTitle").textContent =
    shop ? "Edit Shop" : "Add New Shop";

  $("shopName").value = shop?.shopName || "";
  $("shopCode").value = shop?.shopCode || "";
  $("shopCode").readOnly = !!shop;

  $("shopOwner").value = shop?.ownerName || "";
  $("shopPhone").value = shop?.phone || "";
  $("shopAddress").value = shop?.address || "";
  $("shopArea").value = shop?.area || "";
  $("shopType").value = shop?.shopType || "Dealer";
  $("shopOpeningDate").value = shop?.openingDate || today();
  $("shopStatus").value = shop?.status || "Average";
  $("shopCreditDays").value = shop?.creditPeriodDays ?? "";

  $("shopPhoto").value = "";
  selectedShopPhotoURL = shop?.photoURL || "";

  if (selectedShopPhotoURL) {
    $("shopPhotoPreviewImg").src = selectedShopPhotoURL;
    show("shopPhotoPreview");
  } else {
    hide("shopPhotoPreview");
  }

  hide("shopListView");
  hide("shopProfileView");
  show("shopFormView");
}


// CANCEL SHOP FORM
$("cancelShopForm")?.addEventListener("click", () => {
  const wasEditing = !!editingShopId;
  const previousShopId = editingShopId;

  editingShopId = null;

  hide("shopFormView");

  if (wasEditing && previousShopId) {
    openShopProfile(previousShopId);
  } else {
    show("shopListView");
  }
});


// OPEN ADD SHOP FORM
$("openAddShop")?.addEventListener("click", () => {
  openShopForm();
});


$("shopSearch")?.addEventListener("input", () => {
  renderShops(val("shopSearch"));
});

$("shopPhoto")?.addEventListener("change", () => {
  const file = $("shopPhoto").files[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    $("shopPhoto").value = "";
    return notice("শুধু Image Upload করা যাবে।", "bad");
  }

  if (file.size > 5 * 1024 * 1024) {
    $("shopPhoto").value = "";
    return notice("ছবির সাইজ 5 MB-এর কম হতে হবে।", "bad");
  }

  $("shopPhotoPreviewImg").src = URL.createObjectURL(file);
  show("shopPhotoPreview");
});

$("saveShop")?.addEventListener("click", async () => {
  const isEdit = !!editingShopId;
  const savedShopId = editingShopId;

  if (!perms(isEdit ? "salesEdit" : "salesCreate")) {
    return notice("Permission নেই।", "bad");
  }

  const shopName = val("shopName").trim();
  const shopCode = val("shopCode").trim();
  const codeKey = shopCodeKey(shopCode);

  if (!shopName || !shopCode) {
    return notice("Shop Name ও Shop Code দিতে হবে।", "bad");
  }

  if (!/^[a-zA-Z0-9_-]{2,30}$/.test(shopCode)) {
    return notice("Shop Code-এ শুধু English letter, number, _ এবং - ব্যবহার করো (২–৩০ অক্ষর)।", "bad");
  }

  if (!/^\d*$/.test(val("shopCreditDays"))) {
    return notice("Credit Period সঠিকভাবে দাও।", "bad");
  }

  if (!isEdit && shops.some(s =>
    shopCodeKey(s.shopCode) === codeKey
  )) {
    return notice("এই Shop Code আগে থেকেই ব্যবহার করা হয়েছে।", "bad");
  }

  const file = $("shopPhoto").files[0];

  try {
    let photoURL = selectedShopPhotoURL;

    if (file) {
      notice("Shop Photo Upload হচ্ছে...", "good");

      const formData = new FormData();
      formData.append("file", file);
      formData.append("upload_preset", "rait_profile_photos");

      const response = await fetch(
        "https://api.cloudinary.com/v1_1/ijf3buns/image/upload",
        { method: "POST", body: formData }
      );

      const result = await response.json();

      if (!response.ok || !result.secure_url) {
        throw new Error(result.error?.message || "Photo Upload failed");
      }

      photoURL = result.secure_url;
    }

    const data = {
      shopName,
      shopCode: isEdit
        ? shops.find(s => s.id === editingShopId).shopCode
        : shopCode,
      ownerName: val("shopOwner").trim(),
      phone: val("shopPhone").trim(),
      address: val("shopAddress").trim(),
      area: val("shopArea").trim(),
      shopType: val("shopType"),
      openingDate: val("shopOpeningDate"),
      status: val("shopStatus"),
      creditPeriodDays: Number(val("shopCreditDays") || 0),
      photoURL,
      updatedAt: serverTimestamp()
    };

    if (isEdit) {
      await updateDoc(doc(db, "shops", editingShopId), data);
    } else {
      const newId = codeKey.toLowerCase();

      await setDoc(doc(db, "shops", newId), {
        ...data,
        createdAt: serverTimestamp(),
        createdBy: currentUser.uid
      });
    }

    notice(isEdit ? "Shop Update হয়েছে।" : "Shop যোগ হয়েছে।", "good");

editingShopId = null;
selectedShopPhotoURL = "";

await refreshAll();

hide("shopFormView");

if (isEdit && savedShopId) {
  await openShopProfile(savedShopId);
} else {
  show("shopListView");
}

  } catch (e) {
    console.error("Shop save failed:", e);
    notice(friendly(e), "bad");
  }
});



// DATABASE READ

async function readCol(name) {
  const s = await getDocs(collection(db, name));

  return s.docs.map(d => ({
    id: d.id,
    ...d.data()
  }));
}


// REFRESH ALL DATA

async function refreshAll() {

  // Load members first for creator information
  await renderMembers();

  if (perms("salesRead")) {
    sales = await readCol("sales");
    renderSales();
    renderReports();
  shops = await readCol("shops");
renderShops(val("shopSearch"));
    renderSalesShopOptions();
  
  }

  if (perms("stockRead")) {
    products = await readCol("products");
    restocks = await readCol("restocks");

    renderProducts();
renderProductsGallery();
renderSaleProductPicker();
    renderReports();
  }

  if (profile?.role === "owner") {
    await renderRequests();
  }
  renderHome();
}


// ==========================================
// MEMBERS DIRECTORY
// ==========================================

async function renderMembers() {

  const membersList = $("membersList");
  const memberSearch = $("memberSearch");

  if (!membersList || !memberSearch) return;

  membersList.textContent = "Members Loading...";

  try {

    members = await readCol("users");

    const activeMembers = members.filter(
  u => u.active === true
);

    function displayMembers(searchText = "") {

      const query = String(searchText).toLowerCase().trim();

      const filtered = activeMembers.filter(u => {

        const name = String(u.name || "").toLowerCase();
        const username = String(u.username || "").toLowerCase();

        return (
          name.includes(query) ||
          username.includes(query)
        );

      });

      membersList.innerHTML = filtered.map(u => {

        const photoURL =
          typeof u.photoURL === "string" &&
          /^https:\/\/res\.cloudinary\.com\/[a-zA-Z0-9_-]+\/image\/upload\//.test(u.photoURL)
            ? u.photoURL
            : "";

        return `
  <div class="item" style="
    background:#ffffff;
    border:1px solid #e2e6e9;
    border-radius:16px;
    padding:16px;
    margin-bottom:14px;
    box-shadow:0 3px 12px rgba(0,0,0,0.045);
  ">

    <div style="
      display:flex;
      align-items:center;
      gap:13px;
    ">

      <div style="
        width:62px;
        height:62px;
        min-width:62px;
        border-radius:50%;
        overflow:hidden;
        background:#edf1f4;
        display:flex;
        align-items:center;
        justify-content:center;
        border:2px solid #e2e6e9;
      ">
        ${
          photoURL
            ? `<img src="${esc(photoURL)}" alt="Profile" style="width:100%;height:100%;object-fit:cover;">`
            : `<span style="font-size:27px;">👤</span>`
        }
      </div>

      <div style="flex:1;min-width:0;">

        <div style="
          font-size:16px;
          font-weight:700;
          color:#171717;
          overflow-wrap:anywhere;
        ">
          ${esc(u.name || "Name not set")}
        </div>

        <div style="
          font-size:13px;
          color:#737373;
          margin-top:3px;
        ">
          @${esc(u.username || "No username")}
        </div>

        <span style="
          display:inline-block;
          margin-top:7px;
          padding:4px 10px;
          border-radius:20px;
          background:#e8f5ec;
          color:#24743b;
          font-size:11px;
          font-weight:700;
        ">
                    ● Active
        </span>

      </div>

    </div>

    <div style="
      height:1px;
      background:#eeeeee;
      margin:15px 0;
    "></div>

    <div style="
      display:grid;
      grid-template-columns:1fr 1fr;
      gap:14px 10px;
    ">

      <div style="min-width:0;">
        <div style="font-size:10px;color:#888;font-weight:700;">POSITION</div>
        <div style="font-size:12px;color:#222;margin-top:4px;">
          ${esc(u.position || "—")}
        </div>
      </div>

      <div style="min-width:0;">
        <div style="font-size:10px;color:#888;font-weight:700;">PHONE</div>
        <div style="font-size:12px;color:#222;margin-top:4px;overflow-wrap:anywhere;">
          ${esc(u.phone || "—")}
        </div>
      </div>

    </div>

    <div style="
      margin-top:14px;
      padding-top:12px;
      border-top:1px solid #eeeeee;
    ">
      <div style="font-size:10px;color:#888;font-weight:700;">EMAIL</div>
      <div style="font-size:12px;color:#222;margin-top:4px;overflow-wrap:anywhere;">
        ${esc(u.email || "—")}
      </div>
    </div>

  </div>
`;

      }).join("") || "কোনো Member পাওয়া যায়নি।";

    }

    memberSearch.oninput = () => {
      displayMembers(memberSearch.value);
    };

    displayMembers(memberSearch.value);

  } catch (e) {

    console.error("Members load failed:", e);

    membersList.textContent = "Members Load করা যায়নি।";

    notice(friendly(e), "bad");

  }

}

// ==========================================
// PRODUCT SELECTOR IN SALES ENTRY
// ==========================================

function setupSaleProductPicker() {
  const oldInput = $("sProducts");

  if (!oldInput || $("saleProductPicker")) return;

  const wrapper = document.createElement("div");

  wrapper.id = "saleProductPicker";

  wrapper.innerHTML = `
    <h3>Products Sold</h3>

    <div style="
      display:flex;
      gap:8px;
      flex-wrap:wrap;
      margin-bottom:12px;
    ">
      <select
        id="saleProductSelect"
        style="flex:2;min-width:160px"
      ></select>

      <input
        id="saleProductQty"
        type="number"
        min="1"
        step="1"
        placeholder="Quantity"
        style="flex:1;min-width:100px"
      >

      <button
        type="button"
        id="addSaleProduct"
      >Add Product</button>
    </div>

    <div id="saleProductRows"></div>
  `;

  oldInput.parentNode.insertBefore(wrapper, oldInput);

  oldInput.style.display = "none";

  if (
    oldInput.previousElementSibling &&
    oldInput.previousElementSibling.tagName === "LABEL"
  ) {
    oldInput.previousElementSibling.style.display = "none";
  }

  $("addSaleProduct").addEventListener("click", () => {

    const productId = val("saleProductSelect");
    const quantity = Number(val("saleProductQty"));

    const product = products.find(p => p.id === productId);

    if (!product) {
      return notice(
        "আগে Stock থেকে Product যোগ করো।",
        "bad"
      );
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      return notice("সঠিক Quantity দাও।", "bad");
    }

    const existing = saleDraftItems.find(
      x => x.productId === productId
    );

    const alreadyAdded = existing?.quantity || 0;
    const available = remaining(product);

    if (alreadyAdded + quantity > available) {
      return notice(
        `Available stock ${available}। এই পণ্যের জন্য মোট ${alreadyAdded + quantity} দিতে চেয়েছ।`,
        "bad"
      );
    }

    if (existing) {
      existing.quantity += quantity;
    } else {
      saleDraftItems.push({
        productId: product.id,
        name: product.name,
        variant: product.variant,
        quantity
      });
    }

    $("saleProductQty").value = "";

    renderSaleDraftItems();
  });

  renderSaleProductPicker();
  renderSaleDraftItems();
  }
    
// UPDATE PRODUCT DROPDOWN

function renderSaleProductPicker() {
  const select = $("saleProductSelect");

  if (!select) return;

  select.innerHTML = products.map(p => `
    <option value="${esc(p.id)}">
      ${esc(p.name)} — ${esc(p.variant)}
      (Stock: ${remaining(p)})
    </option>
  `).join("");

  if (!products.length) {
    select.innerHTML = `
      <option value="">No products available</option>
    `;
  }
}


// SELECTED PRODUCT LIST

function renderSaleDraftItems() {
  const box = $("saleProductRows");

  if (!box) return;

  box.innerHTML = saleDraftItems.map((item, index) => `
    <div class="item">
      <b>${esc(item.name)} — ${esc(item.variant)}</b>
      · Quantity: ${item.quantity}

      <button
        type="button"
        class="secondary"
        data-remove-sale-product="${index}"
      >Remove</button>
    </div>
  `).join("") || "এখনো কোনো Product নির্বাচন করা হয়নি।";

  box.querySelectorAll("[data-remove-sale-product]").forEach(button => {

    button.addEventListener("click", () => {

      saleDraftItems.splice(
        Number(button.dataset.removeSaleProduct),
        1
      );

      renderSaleDraftItems();
    });
  });
}

// SALES SHOP SELECTOR

function renderSalesShopOptions() {
  const list = $("salesShopOptions");
  if (!list) return;

  list.innerHTML = shops
    .filter(s => s.status !== "Inactive")
    .map(s => `
      <option value="${esc(s.shopName)} (${esc(s.shopCode)})"></option>
    `).join("");
}

function findSelectedSalesShop() {
  const search = val("sShopSearch").trim().toLowerCase();

  return shops.find(s =>
    `${s.shopName} (${s.shopCode})`.toLowerCase() === search
  );
}

$("sShopSearch")?.addEventListener("input", () => {
  const shop = findSelectedSalesShop();

  $("sShopId").value = shop?.id || "";
  $("sShop").value = shop ? "1" : "0";
});

$("sShopSearch")?.addEventListener("change", () => {
  const shop = findSelectedSalesShop();

  if (!shop) {
    $("sShopSearch").value = "";
    $("sShopId").value = "";
    $("sShop").value = "0";
    return notice("তালিকা থেকে একটি সঠিক Shop নির্বাচন করো।", "bad");
  }
});

// AUTOMATIC CREDIT & TOTAL COLLECTION

function updateSalesAmounts() {
  const deliveryValue = val("sDelivery");
  const cashValue = val("sCash");
  const dueValue = val("sDue");

  const delivery = Number(deliveryValue || 0);
  const cash = Number(cashValue || 0);
  const due = Number(dueValue || 0);

  $("sCredit").value =
    deliveryValue === "" && cashValue === ""
      ? ""
      : Math.max(0, delivery - cash);

  $("sTotal").value =
    cashValue === "" && dueValue === ""
      ? ""
      : cash + due;
}

$("sDelivery")?.addEventListener("input", updateSalesAmounts);
$("sCash")?.addEventListener("input", updateSalesAmounts);
$("sDue")?.addEventListener("input", updateSalesAmounts);

if ($("sCredit")) $("sCredit").readOnly = true;

updateSalesAmounts();


// ==========================================
// SALES ENTRY
// ==========================================

$("saveSale")?.addEventListener("click", async () => {

  if (!perms("salesCreate")) {
    return notice("Sales entry permission নেই।", "bad");
  }

  try {

    if (!val("sDate")) {
      return notice("Sales date নির্বাচন করো।", "bad");
    }
const hasAmount = [
  "sOrder",
  "sB2C",
  "sDelivery",
  "sCash",
  "sCredit",
  "sDue",
  "sTotal",
  "sCancel"
].some(id => num(id) > 0);

if (!saleDraftItems.length && !hasAmount) {
  return notice(
    "কমপক্ষে একটি Amount অথবা Product Entry দিতে হবে।",
    "bad"
  );
}

    // CHECK STOCK

    for (const item of saleDraftItems) {

      const product = products.find(
        p => p.id === item.productId
      );

      if (!product) {
        return notice(
          "একটি Product Stock-এ পাওয়া যাচ্ছে না।",
          "bad"
        );
      }

      if (item.quantity > remaining(product)) {
        return notice(
          `${product.name} — ${product.variant}: Stock আছে ${remaining(product)}, বিক্রি দিতে চেয়েছ ${item.quantity}`,
          "bad"
        );
      }
    }

    const structuredItems = saleDraftItems.map(item => ({
      productId: item.productId,
      name: item.name,
      variant: item.variant,
      quantity: item.quantity
    }));

    const selectedShop = shops.find(
  s => s.id === val("sShopId")
);

if (val("sShopSearch").trim() && !selectedShop) {
  return notice("সঠিক Shop নির্বাচন করো।", "bad");
}

if (num("sCash") > num("sDelivery")) {
  return notice(
    "Cash কখনো Delivery Amount-এর বেশি হতে পারবে না।",
    "bad"
  );
}

    const data = {
      date: val("sDate"),

      order: num("sOrder"),
      b2c: num("sB2C"),
      shopCount: selectedShop ? 1 : 0,
shopId: selectedShop?.id || "",
shopName: selectedShop?.shopName || "",
      delivery: num("sDelivery"),

      cash: num("sCash"),
      credit: num("sCredit"),
      dueCollection: num("sDue"),
      totalCollection: num("sTotal"),

      cancelled: num("sCancel"),

      // STRUCTURED PRODUCT DATA
      productItems: structuredItems,

      // OLD TEXT FIELD FOR COMPATIBILITY
      productsText: structuredItems.map(item =>
        `${item.name} ${item.variant}: ${item.quantity}`
      ).join(", "),

      createdBy: currentUser.uid,
      createdAt: serverTimestamp()
    };

    if (selectedShop) {
  const shopRef = doc(db, "shops", selectedShop.id);
  const saleRef = doc(collection(db, "sales"));

  const salesInteractionRef = doc(
    collection(db, "shopInteractions")
  );

  const dueInteractionRef = data.dueCollection > 0
    ? doc(collection(db, "shopInteractions"))
    : null;

  await runTransaction(db, async transaction => {
    const shopSnap = await transaction.get(shopRef);

    if (!shopSnap.exists()) {
      throw new Error("নির্বাচিত Shop পাওয়া যায়নি।");
    }

    const currentDue = Number(
      shopSnap.data().currentDue || 0
    );

    const newDue =
      currentDue +
      Number(data.credit || 0) -
      Number(data.dueCollection || 0);

    if (newDue < 0) {
      throw new Error(
        `Collection বেশি হয়েছে। সর্বোচ্চ Collection: ${money(
          currentDue + Number(data.credit || 0)
        )}`
      );
    }

    transaction.update(shopRef, {
      currentDue: newDue,
      updatedAt: serverTimestamp()
    });

    transaction.set(saleRef, {
  ...data,
  shopDueApplied: true
});

    transaction.set(salesInteractionRef, {
      shopId: selectedShop.id,
      eventType: "sales_created",
      description: `Sales Created ${money(data.order)}`,
      amount: Number(data.order || 0),
      actorUid: currentUser.uid,
      actorUsername: profile?.username || "Unknown",
      createdAt: serverTimestamp()
    });

    if (dueInteractionRef) {
      transaction.set(dueInteractionRef, {
        shopId: selectedShop.id,
        eventType: "due_collected",
        description: `Due Collected ${money(data.dueCollection)}`,
        amount: Number(data.dueCollection),
        actorUid: currentUser.uid,
        actorUsername: profile?.username || "Unknown",
        createdAt: serverTimestamp()
      });
    }
  });

} else {
  await addDoc(collection(db, "sales"), data);
}

    
// RESET SALES ENTRY AFTER SUCCESSFUL SAVE

[
  "sOrder",
  "sB2C",
  "sShop",
  "sDelivery",
  "sCash",
  "sCredit",
  "sDue",
  "sTotal",
  "sCancel"
].forEach(id => {
  if ($(id)) $(id).value = "";
});

if ($("sShopSearch")) $("sShopSearch").value = "";
if ($("sShopId")) $("sShopId").value = "";

$("sDate").value = today();
if ($("sProducts")) {
  $("sProducts").value = "";
}

if ($("saleProductQty")) {
  $("saleProductQty").value = "";
}

updateTotalCollection();
    

    saleDraftItems = [];

    renderSaleDraftItems();

    if ($("sProducts")) {
      $("sProducts").value = "";
    }

    notice("Sales entry সংরক্ষিত হয়েছে।", "good");

    await refreshAll();

  } catch (e) {
    console.error(e);
    notice(friendly(e), "bad");
  }
});


// ==========================================
// GET PRODUCT ITEMS FROM SALES
// ==========================================

function getSaleItems(sale) {

  // NEW STRUCTURED SALES

  if (Array.isArray(sale.productItems)) {
    return sale.productItems;
  }

  // OLD TEXT-BASED SALES

  const text = String(sale.productsText || "");

  const items = [];

  text.split(",").forEach(part => {

    const match = part.match(/^(.*?):\s*(\d+)\s*$/);

    if (!match) return;

    const label = match[1].trim();
    const quantity = Number(match[2]);

    const product = products.find(p => {

      const fullName =
        `${p.name} ${p.variant}`.toLowerCase();

      const alternateName =
        `${p.name} — ${p.variant}`.toLowerCase();

      return (
        fullName === label.toLowerCase() ||
        alternateName === label.toLowerCase()
      );
    });

    if (product && quantity > 0) {

      items.push({
        productId: product.id,
        name: product.name,
        variant: product.variant,
        quantity
      });
    }
  });

  return items;
}


// ==========================================
// HOME DASHBOARD
// ==========================================

function renderHome() {

  // WELCOME HEADER

  const now = new Date();
  const hour = now.getHours();

  let greeting = "Good Evening";

  if (hour < 12) {
    greeting = "Good Morning";
  } else if (hour < 17) {
    greeting = "Good Afternoon";
  }

  $("homeGreeting").textContent =
    `${greeting}, ${profile?.name || "User"}!`;

  $("homeDay").textContent =
    now.toLocaleDateString("en-GB", {
      weekday: "long"
    });

  $("homeDate").textContent =
    now.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric"
    });
  
  // CURRENT STOCK SUMMARY

  const totalStock = products.reduce(
    (sum, p) => sum + remaining(p),
    0
  );

  $("homeStockTotal").textContent =
    totalStock.toLocaleString() + " Units";

  $("homeStockDetails").textContent =
    products.length + " Products";

  const stockAlerts = products.filter(
  p => getStockStatus(p).key !== "in"
);

  $("openLowStockFromHome").style.display =
  stockAlerts.length > 0 ? "" : "none";

const criticalCount = products.filter(
  p => getStockStatus(p).key === "critical"
).length;

const outCount = products.filter(
  p => getStockStatus(p).key === "out"
).length;

$("homeLowStockCount").textContent =
  stockAlerts.length + " Products";

$("homeLowStockDetails").textContent =
  `${criticalCount} Critical | ${outCount} Out of Stock`;


  // TODAY'S SALES SUMMARY

  const todaySales = sales.filter(
    sale => sale.date === today()
  );

  const todayOrder = todaySales.reduce(
    (sum, sale) => sum + Number(sale.order || 0),
    0
  );

  const todayCollection = todaySales.reduce(
    (sum, sale) =>
      sum + Number(sale.totalCollection || 0),
    0
  );

  const todayQuantity = todaySales.reduce(
    (sum, sale) =>
      sum + getSaleItems(sale).reduce(
        (total, item) =>
          total + Number(item.quantity || 0),
        0
      ),
    0
  );

  $("homeSalesTotal").textContent = money(todayOrder);

  $("homeSalesDetails").textContent =
    `Collection: ${money(todayCollection)} | ${todaySales.length} Entries | ${todayQuantity} Pcs Sold`;

  
// ==========================================
// REMAINING ORDER & DUE SUMMARY
// ==========================================

const totalOrder = sales.reduce(
  (sum, sale) => sum + Number(sale.order || 0),
  0
);

const totalCancelled = sales.reduce(
  (sum, sale) => sum + Number(sale.cancelled || 0),
  0
);

const totalDelivery = sales.reduce(
  (sum, sale) => sum + Number(sale.delivery || 0),
  0
);

const totalCredit = sales.reduce(
  (sum, sale) => sum + Number(sale.credit || 0),
  0
);

const totalDueCollection = sales.reduce(
  (sum, sale) => sum + Number(sale.dueCollection || 0),
  0
);

$("homeRemainingOrder").textContent =
  money(totalOrder - totalCancelled - totalDelivery);

$("homeRemainingDue").textContent =
  money(totalCredit - totalDueCollection);
  

}


// CREATOR & ENTRY TIME

function getEntryCreator(uid) {
  const user = members.find(u => u.id === uid);

  if (!user) return "Unknown User";

  return user.username
    ? `@${user.username}`
    : (user.email || "Unknown User");
}

function formatEntryTime(timestamp) {
  if (!timestamp) return "Time unavailable";

  const date = timestamp.toDate
    ? timestamp.toDate()
    : new Date(timestamp);

  if (isNaN(date.getTime())) return "Time unavailable";

  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
}




// ==========================================
// SALES LIST
// ==========================================

function renderSales() {

  if (!$("salesList")) return;

  $("salesList").innerHTML =
  sales
    
      .slice()
      .sort((a, b) =>
        (b.date || "").localeCompare(a.date || "")
      )
      .slice(0, 15)
      .map(s => {

        const items = getSaleItems(s);

        // PRODUCT DETAILS

        const itemHTML = items
          .filter(item => Number(item.quantity || 0) !== 0)
          .map(item => `
            <div style="margin-top:5px">
              ${esc(item.name)}
              ${item.variant ? ` ${esc(item.variant)}` : ""}:
              <b>${Number(item.quantity)} pcs</b>
            </div>
          `).join("");

        // ONLY SHOW ENTERED / NON-ZERO DETAILS

        const fields = [
  ["Order", "order", "money"],
  ["B2C", "b2c", "money"],
  [
    s.shopName ? "Shop" : "Shop Count",
    s.shopName ? "shopName" : "shopCount",
    s.shopName ? "text" : "number"
  ],
  ["Delivery", "delivery", "money"],
  ["Cash", "cash", "money"],
  ["Credit", "credit", "money"],
  ["Due Collection", "dueCollection", "money"],
  ["Total Collection", "totalCollection", "money"],
  ["Cancelled", "cancelled", "money"]
];

const detailsHTML = fields
  .filter(([label, key, type]) =>
    type === "text"
      ? !!s[key]
      : Number(s[key] || 0) !== 0
  )
  .map(([label, key, type]) => `
    <div style="margin-top:5px">
      ${label}:
      <b>${
        type === "money"
          ? money(s[key])
          : type === "text"
            ? esc(s[key])
            : Number(s[key])
      }</b>
    </div>
  `).join("");

        // ENTRY DISPLAY ORDER

        return `
          <div class="item">

            <b>${esc(s.date || "")}</b>

            ${
              detailsHTML
                ? `
                  <div style="margin-top:10px">
                    ${detailsHTML}
                  </div>
                `
                : ""
            }

            ${
              itemHTML
                ? `
                  <div style="margin-top:10px">
                    <b>Products Sold:</b>
                    ${itemHTML}
                  </div>
                `
                : ""
            }

            <div style="
              margin-top:10px;
              font-size:12px;
              color:#647484;
            ">
              Added by: ${esc(getEntryCreator(s.createdBy))}
              <br>
              Entry Time: ${esc(formatEntryTime(s.createdAt))}
            </div>

            ${
              perms("salesDelete")
                ? `
                  <button
                    class="secondary"
                    data-del-sale="${esc(s.id)}"
                  >Delete</button>
                `
                : ""
            }

          </div>
        `;
      })
      .join("");

  document.querySelectorAll("[data-del-sale]").forEach(b => {

  b.addEventListener("click", async () => {
    if (!perms("salesDelete")) {
      return notice("Delete permission নেই।", "bad");
    }

    if (!confirm("এই entry delete করবে?")) return;

    try {
      const saleRef = doc(db, "sales", b.dataset.delSale);
      const interactionRef = doc(
        collection(db, "shopInteractions")
      );

      await runTransaction(db, async transaction => {

        const saleSnap = await transaction.get(saleRef);

        if (!saleSnap.exists()) {
          throw new Error("Sales entry পাওয়া যায়নি।");
        }

        const sale = saleSnap.data();

        let shopRef = null;
        let shopSnap = null;

        if (sale.shopDueApplied === true && sale.shopId) {
          shopRef = doc(db, "shops", sale.shopId);
          shopSnap = await transaction.get(shopRef);

          if (!shopSnap.exists()) {
            throw new Error("সংশ্লিষ্ট Shop পাওয়া যায়নি।");
          }
        }

        if (shopSnap) {
          const currentDue = Number(
            shopSnap.data().currentDue || 0
          );

          const restoredDue =
            currentDue -
            Number(sale.credit || 0) +
            Number(sale.dueCollection || 0);

          if (restoredDue < 0) {
            throw new Error(
              "Shop Due হিসাব মিলছে না। Delete করা যায়নি।"
            );
          }

          transaction.update(shopRef, {
            currentDue: restoredDue,
            updatedAt: serverTimestamp()
          });

          transaction.set(interactionRef, {
            shopId: sale.shopId,
            eventType: "sales_deleted",
            description: `Sales Deleted ${money(sale.order)}`,
            amount: Number(sale.order || 0),
            actorUid: currentUser.uid,
            actorUsername: profile?.username || "Unknown",
            createdAt: serverTimestamp()
          });
        }

        transaction.delete(saleRef);
      });

      notice("Sales entry delete হয়েছে।", "good");

      await refreshAll();

    } catch (e) {
      console.error("Sales delete failed:", e);
      notice(friendly(e), "bad");
    }
  });

});
}




// ==========================================
// ADD PRODUCT
// ==========================================

$("addProduct")?.addEventListener("click", async () => {

  if (!perms("stockCreate")) {
    return notice("Stock create permission নেই।", "bad");
  }

  const name = val("pName").trim();
  const variant = val("pVariant").trim();
  const opening = num("pOpening");
  const minimum = num("pMinimum");
  const barcode = val("pBarcode").trim();

  if (!name || !variant) {
    return notice(
      "Product name ও variant দাও।",
      "bad"
    );
  }

  if (
  barcode &&
  products.some(
    p => String(p.barcode || "").trim() === barcode
  )
) {
  return notice(
    "এই Barcode Number অন্য একটি Product-এ ব্যবহার করা হয়েছে।",
    "bad"
  );
  }

  if (opening < 0) {
    return notice(
      "Opening stock ঋণাত্মক হতে পারে না।",
      "bad"
    );
  }

  try {

    await addDoc(collection(db, "products"), {
      name,
      variant,
      opening,
      minimum,
      barcode,
      createdAt: serverTimestamp()
    });

    $("pName").value = "";
    $("pVariant").value = "";
    $("pOpening").value = "";
    $("pMinimum").value = "";
    $("pBarcode").value = "";

    notice("Product যোগ হয়েছে।", "good");

    await refreshAll();

  } catch (e) {
    notice(friendly(e), "bad");
  }
});


// ==========================================
// ADD RESTOCK
// ==========================================

$("addRestock")?.addEventListener("click", async () => {

  if (!perms("stockCreate")) {
    return notice("Restock permission নেই।", "bad");
  }

  if (!val("rProduct") || num("rQty") < 1) {
    return notice(
      "Product ও Quantity নির্বাচন করো।",
      "bad"
    );
  }

  try {

    await addDoc(collection(db, "restocks"), {
      productId: val("rProduct"),
      quantity: num("rQty"),
      date: val("rDate"),
      createdBy: currentUser.uid,
      createdAt: serverTimestamp()
    });

    notice("Restock সংরক্ষিত হয়েছে।", "good");

    await refreshAll();

  } catch (e) {
    notice(friendly(e), "bad");
  }
});


// ==========================================
// REMAINING STOCK
// ==========================================

function remaining(p) {

  const restocked = restocks
    .filter(r => r.productId === p.id)
    .reduce(
      (sum, r) => sum + Number(r.quantity || 0),
      0
    );

  const sold = sales.reduce((sum, sale) => {

    const productQuantity = getSaleItems(sale)
      .filter(item => item.productId === p.id)
      .reduce(
        (total, item) =>
          total + Number(item.quantity || 0),
        0
      );

    return sum + productQuantity;

  }, 0);

  return (
    Number(p.opening || 0) +
    restocked -
    sold
  );
}

// STOCK STATUS

function getStockStatus(p) {
  const stock = remaining(p);
  const minimum = Number(p.minimum || 0);

  if (stock <= 0) {
    return {
      key: "out",
      label: "Out of Stock",
      color: "#dc3545"
    };
  }

  if (minimum > 0 && stock <= minimum / 2) {
    return {
      key: "critical",
      label: "Critical",
      color: "#dc3545"
    };
  }

  if (minimum > 0 && stock <= minimum) {
    return {
      key: "low",
      label: "Low Stock",
      color: "#d97706"
    };
  }

  return {
    key: "in",
    label: "In Stock",
    color: "#198754"
  };
}

// ==========================================
// PRODUCT LIST
// ==========================================


function renderProducts() {

  if ($("rProduct")) {
    $("rProduct").innerHTML = products.map(p => `
      <option value="${esc(p.id)}">
        ${esc(p.name)} — ${esc(p.variant)}
      </option>
    `).join("");
  }

  if ($("productsList")) {
    const stockSummary = `
  <div class="item">
    <h3>Current Stock Summary</h3>

    ${
      products.length
        ? products.map(p => `
            <div style="
              display:flex;
              justify-content:space-between;
              gap:10px;
              padding:8px 0;
              border-bottom:1px solid #ddd;
            ">
              <div>
                <b>${esc(p.name)}</b>
                <div class="muted">${esc(p.variant)}</div>
              </div>

              <div style="
  display:flex;
  align-items:center;
  gap:10px;
  white-space:nowrap;
">
  <span style="
    padding:4px 9px;
    border-radius:20px;
    font-size:11px;
    font-weight:600;
    background:${
      getStockStatus(p).key === "in" ? "#dcfce7" :
      getStockStatus(p).key === "low" ? "#fef3c7" :
      getStockStatus(p).key === "critical" ? "#fee2e2" :
      "#e5e7eb"
    };
    color:${
      getStockStatus(p).key === "in" ? "#166534" :
      getStockStatus(p).key === "low" ? "#92400e" :
      getStockStatus(p).key === "critical" ? "#991b1b" :
      "#374151"
    };
  ">
    ${getStockStatus(p).label}
  </span>

  <b style="font-size:15px;">
    ${remaining(p)}
  </b>
</div>
            </div>
          `).join("")
        : `<div class="muted">কোনো Product নেই।</div>`
    }
  </div>
`;

    $("stockSummary").innerHTML = stockSummary;

$("productsList").innerHTML =
  products.map(p => {

        const productRestocks = restocks
          .filter(r => r.productId === p.id)
          .sort((a, b) =>
            (b.date || "").localeCompare(a.date || "")
          );

        return `
          <div class="item">

            
            <div style="
              display:flex;
              justify-content:space-between;
              align-items:center;
              gap:10px;
            ">

              <div style="min-width:0;">
                <b>${esc(p.name)}</b>
                · ${esc(p.variant)}
              </div>

              ${
                profile?.role === "owner" || perms("stockEdit")
                  ? `
                    <div
                      data-stock-menu-wrap
                      style="position:relative;flex-shrink:0;"
                    >

                      <button
                        type="button"
                        data-stock-menu-toggle
                        aria-label="Product options"
                        aria-expanded="false"
                        style="
                          width:42px;
                          min-width:42px;
                          height:34px;
                          padding:0;
                          margin:0;
                          border:1px solid #ddd;
                          border-radius:8px;
                          background:#f5f5f5;
                          color:#222;
                          font-size:19px;
                          font-weight:bold;
                          letter-spacing:2px;
                        "
                      >•••</button>

                      <div
                        data-stock-menu
                        style="
                          display:none;
                          position:absolute;
                          top:40px;
                          right:0;
                          width:205px;
                          padding:7px;
                          background:#fff;
                          border:1px solid #ddd;
                          border-radius:9px;
                          box-shadow:0 5px 18px rgba(0,0,0,.15);
                          z-index:100;
                        "
                      >

                        ${
                          profile?.role === "owner"
                            ? `
                              <button
                                type="button"
                                class="secondary"
                                data-upload-product-image="${esc(p.id)}"
                                data-stock-menu-action
                                style="width:100%;margin:0 0 5px;text-align:left;"
                              >
                                ${p.imageUrl ? "Replace Product Image" : "Upload Product Image"}
                              </button>
                            `
                            : ""
                        }

                        ${
                          perms("stockEdit")
                            ? `
                              <button
                                type="button"
                                class="secondary"
                                data-edit-product="${esc(p.id)}"
                                data-stock-menu-action
                                style="width:100%;margin:0;text-align:left;"
                              >
                                Edit Product
                              </button>
                            `
                            : ""
                        }

                      </div>
                    </div>
                  `
                  : ""
              }

            </div>

            <div style="margin:8px 0">
              Opening Stock: ${Number(p.opening || 0)}
              <br>
              Minimum Stock: ${Number(p.minimum || 0)}
              <br>
              <b>Remaining: ${remaining(p)}</b>
            </div>
      

            ${
              productRestocks.length
                ? `
                  <div style="margin-top:12px">
                    <b>Restock History</b>
                    ${productRestocks.map(r => `
  <div class="item">

    Date: ${esc(r.date || "")}
    <br>
    Quantity: ${Number(r.quantity || 0)}

    <div style="margin-top:8px;font-size:12px;color:#647484;">
      Added by: ${esc(getEntryCreator(r.createdBy))}
      <br>
      Entry Time: ${esc(formatEntryTime(r.createdAt))}
    </div>

                        

                        ${
  perms("stockDelete")
    ? `
      <div style="
        display:flex;
        justify-content:flex-start;
        margin-top:10px;
      ">
        <button
  class="danger"
  style="font-size:11px;padding:4px 6px;width:auto;min-width:0;"
  data-delete-restock="${esc(r.id)}"
>Delete Restock</button>
      </div>
    `
    : ""
                        }

                      </div>
                    `).join("")}
                  </div>
                `
                : `<div class="muted">কোনো Restock Entry নেই।</div>`
            }

          </div>
        `;
      }).join("") ||
      "এখনো কোনো product যোগ করা হয়নি।";
  }
  

  
  // PRODUCT CARD THREE-DOT MENU

  document.querySelectorAll("[data-stock-menu-toggle]").forEach(button => {

    button.addEventListener("click", event => {

      event.stopPropagation();

      const menu = button.parentElement.querySelector("[data-stock-menu]");

      const isOpen = menu.style.display === "block";

      document.querySelectorAll("[data-stock-menu]").forEach(item => {
        item.style.display = "none";
      });

      document.querySelectorAll("[data-stock-menu-toggle]").forEach(item => {
        item.setAttribute("aria-expanded", "false");
      });

      if (!isOpen) {
        menu.style.display = "block";
        button.setAttribute("aria-expanded", "true");
      }

    });

  });

  // Close menu when clicking outside

  if (!document.documentElement.dataset.stockMenuListener) {

    document.addEventListener("click", event => {

      if (!event.target.closest("[data-stock-menu-wrap]")) {

        document.querySelectorAll("[data-stock-menu]").forEach(menu => {
          menu.style.display = "none";
        });

        document.querySelectorAll("[data-stock-menu-toggle]").forEach(button => {
          button.setAttribute("aria-expanded", "false");
        });

      }

    });

    document.documentElement.dataset.stockMenuListener = "true";
  }
  

  // PRODUCT IMAGE UPLOAD / REPLACE — OWNER ONLY

  document.querySelectorAll("[data-upload-product-image]").forEach(b => {

    b.addEventListener("click", () => {

      if (profile?.role !== "owner") {
        return notice("শুধু Owner Product Image Upload করতে পারবেন।", "bad");
      }

      const product = products.find(
        p => p.id === b.dataset.uploadProductImage
      );

      if (!product) {
        return notice("Product পাওয়া যায়নি।", "bad");
      }

      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";

      input.addEventListener("change", async () => {

        const file = input.files[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
          return notice("শুধু Image Upload করা যাবে।", "bad");
        }

        if (file.size > 5 * 1024 * 1024) {
          return notice("ছবির সাইজ 5 MB-এর কম হতে হবে।", "bad");
        }

        if (profile?.role !== "owner") {
          return notice("Upload করার অনুমতি নেই।", "bad");
        }

        try {

          notice("Product Image Upload হচ্ছে...", "good");

          const formData = new FormData();
          formData.append("file", file);
          formData.append("upload_preset", "rait_profile_photos");

          const response = await fetch(
            "https://api.cloudinary.com/v1_1/ijf3buns/image/upload",
            {
              method: "POST",
              body: formData
            }
          );

          const result = await response.json();

          if (!response.ok) {
            throw new Error(
              result.error?.message || "Cloudinary Upload failed"
            );
          }

          if (!result.secure_url) {
            throw new Error("Image URL পাওয়া যায়নি।");
          }

          await updateDoc(
            doc(db, "products", product.id),
            {
              imageUrl: result.secure_url,
              updatedAt: serverTimestamp()
            }
          );

          product.imageUrl = result.secure_url;

          notice("Product Image সফলভাবে Upload হয়েছে।", "good");

          await refreshAll();

        } catch (e) {
          console.error("Product image upload failed:", e);
          notice("Image Upload Error: " + e.message, "bad");
        }

      });

      input.click();

    });

  });
  
  // EDIT PRODUCT

document.querySelectorAll("[data-edit-product]").forEach(b => {

  b.addEventListener("click", async () => {

    if (!perms("stockEdit")) {
      return notice("Stock edit permission নেই।", "bad");
    }

    const product = products.find(
      p => p.id === b.dataset.editProduct
    );

    if (!product) return;

    const openingText = prompt(
      "নতুন Opening Stock দাও:",
      product.opening || 0
    );

    if (openingText === null) return;

    const opening = Number(openingText);

    if (!Number.isFinite(opening) || opening < 0) {
      return notice("সঠিক Opening Stock দাও।", "bad");
    }

    const minimumText = prompt(
      "নতুন Minimum Stock Quantity দাও:",
      product.minimum || 0
    );

    if (minimumText === null) return;

    const minimum = Number(minimumText);

    if (!Number.isFinite(minimum) || minimum < 0) {
      return notice("সঠিক Minimum Stock দাও।", "bad");
    }

    try {

      await updateDoc(
        doc(db, "products", product.id),
        {
          opening,
          minimum
        }
      );

      notice("Product সফলভাবে Update হয়েছে।", "good");

      await refreshAll();

    } catch (e) {
      notice(friendly(e), "bad");
    }

  });

});


  // EDIT RESTOCK

  document.querySelectorAll("[data-edit-restock]").forEach(b => {

    b.addEventListener("click", async () => {

      if (!perms("stockEdit")) {
        return notice("Stock edit permission নেই।", "bad");
      }

      const restock = restocks.find(
        r => r.id === b.dataset.editRestock
      );

      if (!restock) return;

      const quantityText = prompt(
        "নতুন Restock Quantity:",
        restock.quantity
      );

      if (quantityText === null) return;

      const quantity = Number(quantityText);

      if (!Number.isFinite(quantity) || quantity < 1) {
        return notice("সঠিক Quantity দাও।", "bad");
      }

      const date = prompt(
        "Restock Date (YYYY-MM-DD):",
        restock.date || ""
      );

      if (date === null) return;

      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return notice("সঠিক Date দাও।", "bad");
      }

      try {

        await updateDoc(
          doc(db, "restocks", restock.id),
          {
            quantity,
            date
          }
        );

        notice("Restock আপডেট হয়েছে।", "good");

        await refreshAll();

      } catch (e) {
        notice(friendly(e), "bad");
      }
    });
  });


  // DELETE RESTOCK

  document.querySelectorAll("[data-delete-restock]").forEach(b => {

    b.addEventListener("click", async () => {

      if (!perms("stockDelete")) {
        return notice("Stock delete permission নেই।", "bad");
      }

      if (!confirm("এই Restock Entry Delete করবে?")) return;

      try {

        await deleteDoc(
          doc(db, "restocks", b.dataset.deleteRestock)
        );

        notice("Restock Entry Delete হয়েছে।", "good");

        await refreshAll();

      } catch (e) {
        notice(friendly(e), "bad");
      }
    });
  });

  renderSaleProductPicker();
}


// ==========================================
// ALL PRODUCTS GALLERY
// ==========================================

function renderProductsGallery() {

  const gallery = $("productsGalleryList");
  const count = $("productsGalleryCount");

  if (!gallery) return;

  if (count) {
    count.textContent = products.length + " Products";
  }

  if (!products.length) {
    gallery.innerHTML = `
      <p class="muted" style="grid-column:1/-1;text-align:center;">
        এখনো কোনো Product যোগ করা হয়নি।
      </p>
    `;
    return;
  }

  gallery.innerHTML = products.map(p => {

    const imageURL =
      p.imageUrl || p.imageURL || p.photoURL || "";

    const safeImageURL =
      /^https:\/\/.+/i.test(String(imageURL).trim())
        ? esc(String(imageURL).trim())
        : "";

    const imageHTML = safeImageURL
      ? `
        <img
          class="product-gallery-image"
          src="${safeImageURL}"
          alt="${esc(p.name)}"
          loading="lazy"
        >
      `
      : `
        <div
          class="product-gallery-image"
          style="
            display:flex;
            align-items:center;
            justify-content:center;
            color:#888;
            font-size:12px;
          "
        >
          No Image
        </div>
      `;

    return `
      <div
        class="product-gallery-card"
        data-gallery-product-id="${esc(p.id)}"
      >
        ${imageHTML}

        <div class="product-gallery-info">

          <div class="product-gallery-name">
            ${esc(p.name)}
          </div>

          <div class="product-gallery-variant">
            ${esc(p.variant)}
          </div>

        </div>
      </div>
    `;

  }).join("");

          }


 // OPEN PRODUCT DETAILS FROM GALLERY

$("productsGalleryList")?.addEventListener("click", event => {

  const card = event.target.closest("[data-gallery-product-id]");

  if (!card) return;

  const product = products.find(
    p => p.id === card.dataset.galleryProductId
  );

  if (!product) {
    return notice("Product পাওয়া যায়নি।", "bad");
  }

  hide("productsGalleryPanel");
  showProductDetailsByBarcode(product);

});

// ==========================================
// TOP 3 BEST SELLING PRODUCTS
// LAST 30 DAILY REPORTS
// ==========================================

function renderTopSellingProducts() {

  const container = $("topSellingProducts");
  if (!container) return;

  // Get latest 30 unique report dates
  const reportDates = [...new Set(
    sales
      .map(sale => sale.date)
      .filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date || ""))
  )]
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 30);

  const selectedDates = new Set(reportDates);
  const totals = {};

  // Calculate product-wise quantities
  sales
    .filter(sale => selectedDates.has(sale.date))
    .forEach(sale => {

      getSaleItems(sale).forEach(item => {

        const quantity = Number(item.quantity || 0);
        if (!Number.isFinite(quantity) || quantity <= 0) return;

        const key =
          item.productId ||
          `${item.name}-${item.variant}`;

        totals[key] ??= {
          productId: item.productId || "",
          name: item.name || "Unknown Product",
          variant: item.variant || "",
          quantity: 0
        };

        totals[key].quantity += quantity;

      });

    });

  // Get top 3 products
  const topProducts = Object.values(totals)
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 3);

  if (!topProducts.length) {
    container.innerHTML = `
      <div class="top-selling-empty">
        এখনো পর্যাপ্ত Product Sales Data নেই।
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="top-selling-card">

      <div class="top-selling-header">
        <div>
          <span class="top-selling-kicker">
            SALES PERFORMANCE
          </span>
          <h3>Top 3 Best Selling Products</h3>
        </div>

        <span class="top-selling-period">
          LAST 30 REPORTS
        </span>
      </div>

      <div class="top-selling-list">

        ${topProducts.map((item, index) => {

          const product =
  products.find(p =>
    String(p.id || "").trim() ===
    String(item.productId || "").trim()
  ) ||
  products.find(p =>
    String(p.name || "").trim().toLowerCase() ===
    String(item.name || "").trim().toLowerCase() &&
    String(p.variant || "").trim().toLowerCase() ===
    String(item.variant || "").trim().toLowerCase()
  );

          const imageURL =
            product?.imageUrl ||
            product?.imageURL ||
            product?.photoURL ||
            "";

          const safeImageURL =
            /^https:\/\/.+/i.test(String(imageURL).trim())
              ? esc(String(imageURL).trim())
              : "";

          return `
            <div class="top-selling-item">

              <div class="top-selling-rank">
                ${String(index + 1).padStart(2, "0")}
              </div>

              <div class="top-selling-image">
                ${
                  safeImageURL
                    ? `<img src="${safeImageURL}"
                         alt="${esc(item.name)}"
                         onerror="this.style.display='none';this.nextElementSibling.style.display='flex';">`
                    : ""
                }

                <div class="top-selling-fallback"
                     style="display:${safeImageURL ? "none" : "flex"}">
                  <svg viewBox="0 0 24 24"
                       width="25" height="25"
                       fill="none"
                       stroke="currentColor"
                       stroke-width="1.7"
                       stroke-linecap="round"
                       stroke-linejoin="round">
                    <path d="m12 2 9 5-9 5-9-5 9-5Z"/>
                    <path d="M3 7v10l9 5 9-5V7"/>
                    <path d="M12 12v10"/>
                  </svg>
                </div>
              </div>

              <div class="top-selling-info">
                <div class="top-selling-name">
                  ${esc(item.name)}
                </div>
                <div class="top-selling-variant">
                  ${esc(item.variant || " ")}
                </div>
                <div class="top-selling-quantity-label">
                  SOLD QUANTITY
                </div>
              </div>

              <div class="top-selling-quantity">
                ${item.quantity.toLocaleString("en-BD")}
                <span>pcs</span>
              </div>

            </div>
          `;

        }).join("")}

      </div>
    </div>
  `;
          }

// ==========================================
// DAILY + PRODUCT-WISE REPORTS
// ==========================================

function renderReports() {

  if (!$("reportList")) return;
 
  renderTopSellingProducts();

  const groups = {};
  const productTotals = {};
const dailyProductTotals = {};

  sales.forEach(sale => {

    const date = sale.date || "Unknown";

    // DAILY TOTALS

    groups[date] ??= {
  count: 0,
  order: 0,
  b2c: 0,
  delivery: 0,
  cash: 0,
  credit: 0,
  dueCollection: 0,
  collection: 0,
  cancelled: 0,
  shopCount: 0
};

groups[date].count++;

[
  "order",
  "b2c",
  "delivery",
  "cash",
  "credit",
  "dueCollection",
  "totalCollection",
  "cancelled",
  "shopCount"
].forEach(key => {
  const reportKey =
    key === "totalCollection" ? "collection" : key;

  groups[date][reportKey] +=
    Number(sale[key] || 0);
});


// PRODUCT TOTALS + DATE-WISE PRODUCT TOTALS

dailyProductTotals[date] ??= {};

getSaleItems(sale).forEach(item => {

  const key =
    item.productId ||
    `${item.name}-${item.variant}`;

  productTotals[key] ??= {
    name: item.name || "Unknown",
    variant: item.variant || "",
    quantity: 0
  };

  productTotals[key].quantity +=
    Number(item.quantity || 0);

  dailyProductTotals[date][key] ??= {
    name: item.name || "Unknown",
    variant: item.variant || "",
    quantity: 0
  };

  dailyProductTotals[date][key].quantity +=
    Number(item.quantity || 0);

}); 
    }); 


  // DAILY REPORT HTML

  const dailyHTML = Object.entries(groups)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, x]) => `

      <div class="item">

        <b>${esc(date)}</b><br>

        Entries: ${x.count}<br>

        Order: ${money(x.order)}<br>

B2C: ${money(x.b2c)}<br>

Shop Count: ${x.shopCount}<br>

Delivery: ${money(x.delivery)}<br>

Cash: ${money(x.cash)}<br>

Credit: ${money(x.credit)}<br>

Due Collection: ${money(x.dueCollection)}<br>

Total Collection: ${money(x.collection)}<br>

Cancelled: ${money(x.cancelled)}

<br><br>

<b>Product Sold:</b>

${
  Object.values(dailyProductTotals[date] || {})
    .map(item => `
      <div style="margin-left:10px; margin-top:5px">
        ${esc(item.name)} — ${esc(item.variant)}:
        <b>${item.quantity} pcs</b>
      </div>
    `).join("") ||
    `<div class="muted">কোনো Product বিক্রি হয়নি।</div>`
}

      </div>

    `).join("");


  // OVERALL PRODUCT REPORT

  const productHTML = Object.values(productTotals)
    .sort((a, b) =>
      a.name.localeCompare(b.name)
    )
    .map(item => `

      <div class="item">

        <b>
          ${esc(item.name)} — ${esc(item.variant)}
        </b>

        <span class="pill">
          Sold: ${item.quantity}
        </span>

      </div>

    `).join("");


  $("reportList").innerHTML = `

    <h3>Daily Sales Reports</h3>

    ${
      dailyHTML ||
      "কোনো sales report নেই।"
    }

    <h3 style="margin-top:20px">
      Product-wise Sales
    </h3>

    ${
      productHTML ||
      "এখনো কোনো Product বিক্রির তথ্য নেই।"
    }

  `;
}



// ==========================================
// DATE RANGE COMBINED REPORT
// ==========================================

function renderRangeReport(startDate, endDate) {

  const output = $("rangeReportList");
  if (!output) return;

  if (!startDate || !endDate) {
    output.innerHTML =
      `<div class="status">দুটি Date নির্বাচন করো।</div>`;
    return;
  }

  if (startDate > endDate) {
    output.innerHTML =
      `<div class="status bad">Start Date, End Date-এর পরে হতে পারবে না।</div>`;
    return;
  }

  // Select sales within the inclusive date range
  const selectedSales = sales.filter(sale =>
    sale.date &&
    sale.date >= startDate &&
    sale.date <= endDate
  );

  if (!selectedSales.length) {
    output.innerHTML =
      `<div class="item">এই Date Range-এ কোনো Sales Report নেই।</div>`;
    return;
  }

  // Combined financial and entry totals
  const totals = {
    count: 0,
    order: 0,
    b2c: 0,
    shopCount: 0,
    delivery: 0,
    cash: 0,
    credit: 0,
    dueCollection: 0,
    collection: 0,
    cancelled: 0
  };

  const productTotals = {};

  selectedSales.forEach(sale => {

    totals.count++;

    [
      "order",
      "b2c",
      "shopCount",
      "delivery",
      "cash",
      "credit",
      "dueCollection",
      "cancelled"
    ].forEach(key => {
      totals[key] += Number(sale[key] || 0);
    });

    totals.collection +=
      Number(sale.totalCollection || 0);

    // Combined product quantities
    getSaleItems(sale).forEach(item => {

      const key =
        item.productId ||
        `${item.name}-${item.variant}`;

      productTotals[key] ??= {
        name: item.name || "Unknown",
        variant: item.variant || "",
        quantity: 0
      };

      productTotals[key].quantity +=
        Number(item.quantity || 0);

    });

  });

  const productHTML = Object.values(productTotals)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(item => `
      <div style="margin-left:10px;margin-top:5px">
        ${esc(item.name)} — ${esc(item.variant)}:
        <b>${item.quantity} pcs</b>
      </div>
    `).join("");

  output.innerHTML = `

    <div class="item">

      <b>${esc(startDate)} থেকে ${esc(endDate)}</b>

      <br><br>

      <b>Combined Sales Summary</b><br>

      Entries: ${totals.count}<br>
      Order: ${money(totals.order)}<br>
      B2C: ${money(totals.b2c)}<br>
      Shop Count: ${totals.shopCount}<br>
      Delivery: ${money(totals.delivery)}<br>
      Cash: ${money(totals.cash)}<br>
      Credit: ${money(totals.credit)}<br>
      Due Collection: ${money(totals.dueCollection)}<br>
      Total Collection: ${money(totals.collection)}<br>
      Cancelled: ${money(totals.cancelled)}

      <br><br>

      <b>Product Sold:</b>

      ${
        productHTML ||
        `<div class="muted">কোনো Product বিক্রি হয়নি।</div>`
      }

    </div>

  `;
    }
    

// ==========================================
// REPORT MODE EVENT LISTENERS
// ==========================================

$("dailyModeBtn")?.addEventListener("click", () => {

  $("dailyReportMode").classList.remove("hidden");
  $("rangeReportMode").classList.add("hidden");

  $("dailyModeBtn").classList.remove("secondary");
  $("rangeModeBtn").classList.add("secondary");

});

$("rangeModeBtn")?.addEventListener("click", () => {

  $("dailyReportMode").classList.add("hidden");
  $("rangeReportMode").classList.remove("hidden");

  $("rangeModeBtn").classList.remove("secondary");
  $("dailyModeBtn").classList.add("secondary");

});

$("generateRangeReport")?.addEventListener("click", () => {

  const startDate = $("reportStartDate").value;
  const endDate = $("reportEndDate").value;

  renderRangeReport(startDate, endDate);

});




// ==========================================
// OWNER: REGISTRATION REQUESTS
// ==========================================

async function renderRequests() {

  if (profile?.role !== "owner") return;

  const req = await readCol("registrationRequests");

  if (!$("requestsList")) return;

  $("requestsList").innerHTML =
    req
      .filter(r => r.status === "pending")
      .map(r => `

        <div class="item">

          <b>${esc(r.name)}</b><br>

          ${esc(r.email)}

          <div class="row">

            <button
  class="approve-btn"
  data-approve="${esc(r.id)}"
>
  Approve
</button>

            <button
              class="danger"
              data-reject="${esc(r.id)}"
            >
              Reject
            </button>

          </div>

        </div>

      `).join("") ||
      "কোনো pending request নেই।";


  // APPROVE

  document.querySelectorAll("[data-approve]").forEach(b => {

    b.addEventListener("click", async () => {

      if (profile?.role !== "owner") {
        return notice("শুধু Owner অনুমোদন দিতে পারবেন।", "bad");
      }

      const r = req.find(
        x => x.id === b.dataset.approve
      );

      if (!r) return;

      try {

        await setDoc(
          doc(db, "users", r.uid),
          {
            name: r.name,
            username: r.username,
            email: r.email,
            role: "staff",
            active: true,

            permissions: {
              salesRead: true,
              salesCreate: false,
              salesEdit: false,
              salesDelete: false,

              stockRead: true,
              stockCreate: false,
              stockEdit: false,
              stockDelete: false,

              reportsRead: true,
              usersManage: false
            }
          }
        );

        await updateDoc(
          doc(db, "registrationRequests", r.id),
          {
            status: "approved",
            approvedAt: serverTimestamp(),
            approvedBy: currentUser.uid
          }
        );

        notice(
          "ব্যবহারকারী অনুমোদিত হয়েছে।",
          "good"
        );

        await renderRequests();

      } catch (e) {
        notice(friendly(e), "bad");
      }
    });
  });


  // REJECT

  document.querySelectorAll("[data-reject]").forEach(b => {

    b.addEventListener("click", async () => {

      if (profile?.role !== "owner") {
        return notice("শুধু Owner request reject করতে পারবেন।", "bad");
      }

      if (!confirm("Request reject করবে?")) return;

      try {

        await updateDoc(
          doc(db, "registrationRequests", b.dataset.reject),
          {
            status: "rejected",
            reviewedAt: serverTimestamp()
          }
        );

        notice("Request reject করা হয়েছে।", "good");

        await renderRequests();

      } catch (e) {
        notice(friendly(e), "bad");
      }
    });
  });
}


// ==========================================
// INITIALIZE PRODUCT PICKER
// ==========================================

setupSaleProductPicker();


// ==========================================
// BUSINESS ANALYSIS: SALES ANALYSIS
// ==========================================

(() => {

  let salesMode = "daily";
  let salesWindowOffset = 0;
  let salesSelectedYear = new Date().getFullYear();

  const dayMs = 86400000;

  function dateKey(date) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
  }

  function parseDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function shiftDate(date, days) {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
  }

  function periodLabel(date, mode) {
    if (mode === "daily") {
      return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short"
      });
    }

    if (mode === "weekly") {
      return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short"
      });
    }

    return date.toLocaleDateString("en-GB", {
      month: "short"
    });
  }

  function getSalesTotal(start, end) {
    return sales.reduce((sum, sale) => {
      if (
        !sale.date ||
        sale.date < dateKey(start) ||
        sale.date > dateKey(end)
      ) return sum;

      return sum + Number(sale.order || 0);
    }, 0);
  }

  function renderSalesAnalysis() {

    const chart = $("salesAnalysisChart");
    if (!chart) return;

    const todayDate = parseDate(today());
    let periods = [];
    let previousTotal = 0;
    let periodName = "";

    if (salesMode === "daily") {

      const start = shiftDate(
  todayDate,
  -((todayDate.getDay() + 1) % 7) +
  salesWindowOffset * 7
);
      const end = shiftDate(start, 6);

      periods = Array.from({ length: 7 }, (_, i) => {
        const date = shiftDate(start, i);

        return {
          label: periodLabel(date, "daily"),
          total: getSalesTotal(date, date)
        };
      });

      previousTotal = getSalesTotal(
        shiftDate(start, -7),
        shiftDate(start, -1)
      );

      $("salesAnalysisPeriodLabel").textContent =
        `${dateKey(start)} – ${dateKey(end)}`;

      $("salesAnalysisYearWrap").classList.add("hidden");

      periodName = "Day";
    }

    if (salesMode === "weekly") {

      const currentWeekStart = shiftDate(
        todayDate,
        -((todayDate.getDay() + 1) % 7)
      );

      const endWeekStart = shiftDate(
        currentWeekStart,
        salesWindowOffset * 56
      );

      const firstWeekStart = shiftDate(endWeekStart, -49);

      periods = Array.from({ length: 8 }, (_, i) => {
        const start = shiftDate(firstWeekStart, i * 7);
        const end = shiftDate(start, 6);

        return {
          label: `W${i + 1}`,
          total: getSalesTotal(start, end),
          start,
          end
        };
      });

      previousTotal = getSalesTotal(
        shiftDate(firstWeekStart, -56),
        shiftDate(firstWeekStart, -1)
      );

      $("salesAnalysisPeriodLabel").textContent =
        `${dateKey(firstWeekStart)} – ${dateKey(endWeekStart)}`;

      $("salesAnalysisYearWrap").classList.add("hidden");

      periodName = "Week";
    }

    if (salesMode === "monthly") {

      $("salesAnalysisYearWrap").classList.remove("hidden");

      periods = Array.from({ length: 12 }, (_, i) => {
        const start = new Date(salesSelectedYear, i, 1);
        const end = new Date(salesSelectedYear, i + 1, 0);

        return {
          label: periodLabel(start, "monthly"),
          total: getSalesTotal(start, end)
        };
      });

      previousTotal = getSalesTotal(
        new Date(salesSelectedYear - 1, 0, 1),
        new Date(salesSelectedYear - 1, 11, 31)
      );

      $("salesAnalysisPeriodLabel").textContent =
        String(salesSelectedYear);

      periodName = "Month";
    }

    const total = periods.reduce(
      (sum, p) => sum + p.total, 0
    );

    const average = total / periods.length;

    const highest = periods.reduce(
      (a, b) => b.total > a.total ? b : a
    );

    const lowest = periods.reduce(
      (a, b) => b.total < a.total ? b : a
    );

    const growth = previousTotal === 0
      ? (total === 0 ? 0 : null)
      : ((total - previousTotal) / previousTotal) * 100;

    $("salesMetricTotal").textContent = money(total);
    $("salesMetricAverage").textContent = money(average);

    $("salesMetricHighest").textContent =
      `${highest.label} · ${money(highest.total)}`;

    $("salesMetricLowest").textContent =
      `${lowest.label} · ${money(lowest.total)}`;

    $("salesMetricGrowth").textContent =
      growth === null
        ? "No previous period data"
        : `${growth > 0 ? "+" : ""}${growth.toFixed(1)}%`;

    const maxValue = Math.max(
      ...periods.map(p => p.total),
      1
    );

    chart.innerHTML = `
      <div style="
        display:flex;
        align-items:flex-end;
        gap:6px;
        height:175px;
        padding:8px 2px 0;
        border-bottom:1px solid #ccc;
      ">
        ${periods.map((p, i) => {
          const height = Math.max(
            3,
            (p.total / maxValue) * 125
          );

          return `
            <div style="
              flex:1;
              min-width:0;
              height:100%;
              display:flex;
              flex-direction:column;
              justify-content:flex-end;
              align-items:center;
              gap:6px;
            ">
              <span style="
                font-size:9px;
                color:#555;
                white-space:nowrap;
              ">${p.total ? Math.round(p.total).toLocaleString("en-BD") : ""}</span>

              <div style="
                width:100%;
                max-width:32px;
                height:${height}px;
                background:${p.total === highest.total ? "#111" : "#bdbdbd"};
                border-radius:5px 5px 0 0;
              "></div>

              <span style="
                font-size:10px;
                color:#555;
              ">${p.label}</span>
            </div>
          `;
        }).join("")}
      </div>
    `;

    const nextButton = $("salesAnalysisNext");

    if (nextButton) {
      nextButton.disabled =
        salesMode === "daily"
          ? salesWindowOffset >= 0
          : salesMode === "weekly"
            ? salesWindowOffset >= 0
            : false;

      nextButton.style.opacity =
        nextButton.disabled ? "0.35" : "1";
    }

  }

  function setSalesMode(mode) {

    salesMode = mode;
    salesWindowOffset = 0;

    ["daily", "weekly", "monthly"].forEach(name => {
      const button = $("sales" +
        name.charAt(0).toUpperCase() + name.slice(1) +
        "Tab");

      if (!button) return;

      button.classList.toggle("secondary", name !== mode);
    });

    renderSalesAnalysis();
  }

  $("salesDailyTab")?.addEventListener("click", () =>
    setSalesMode("daily")
  );

  $("salesWeeklyTab")?.addEventListener("click", () =>
    setSalesMode("weekly")
  );

  $("salesMonthlyTab")?.addEventListener("click", () =>
    setSalesMode("monthly")
  );

  $("salesAnalysisPrev")?.addEventListener("click", () => {

    if (salesMode === "monthly") {
      salesSelectedYear--;
      $("salesAnalysisYear").value = salesSelectedYear;
    } else {
      salesWindowOffset--;
    }

    renderSalesAnalysis();
  });

  $("salesAnalysisNext")?.addEventListener("click", () => {

    if (salesMode === "monthly") {
      salesSelectedYear++;
      $("salesAnalysisYear").value = salesSelectedYear;
    } else if (salesWindowOffset < 0) {
      salesWindowOffset++;
    }

    renderSalesAnalysis();
  });

  const yearSelect = $("salesAnalysisYear");

  if (yearSelect) {

    const currentYear = new Date().getFullYear();

    for (let year = currentYear; year >= currentYear - 10; year--) {
      const option = document.createElement("option");
      option.value = year;
      option.textContent = year;
      yearSelect.appendChild(option);
    }

    yearSelect.value = salesSelectedYear;

    yearSelect.addEventListener("change", () => {
      salesSelectedYear = Number(yearSelect.value);
      renderSalesAnalysis();
    });
  }

  $("openAnalysisFromHome")?.addEventListener(
    "click",
    renderSalesAnalysis
  );

})();


// ==========================================
// BUSINESS ANALYSIS: COLLECTION ANALYSIS
// ==========================================

(() => {

  let collectionMode = "daily";
  let collectionOffset = 0;
  let collectionYear = new Date().getFullYear();

  function collectionDateKey(date) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
  }

  function collectionParseDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function collectionShiftDate(date, days) {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
  }

  function collectionGetTotals(start, end) {

    const totals = {
      cash: 0,
      credit: 0,
      due: 0,
      total: 0
    };

    sales.forEach(sale => {

      if (
        !sale.date ||
        sale.date < collectionDateKey(start) ||
        sale.date > collectionDateKey(end)
      ) return;

      totals.cash += Number(sale.cash || 0);
      totals.credit += Number(sale.credit || 0);
      totals.due += Number(sale.dueCollection || 0);
      totals.total += Number(sale.totalCollection || 0);

    });

    return totals;
  }

  function renderCollectionAnalysis() {

    const chart = $("collectionChart");
    if (!chart) return;

    const todayDate = collectionParseDate(today());
    let periods = [];

    if (collectionMode === "daily") {

      const start = collectionShiftDate(
        todayDate,
        -((todayDate.getDay() + 1) % 7) +
        collectionOffset * 7
      );

      periods = Array.from({ length: 7 }, (_, i) => {

        const date = collectionShiftDate(start, i);
        const totals = collectionGetTotals(date, date);

        return {
          label: date.toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short"
          }),
          ...totals
        };

      });

      $("collectionPeriodLabel").textContent =
        `${collectionDateKey(start)} – ${collectionDateKey(collectionShiftDate(start, 6))}`;

      $("collectionYearWrap").classList.add("hidden");
    }

    if (collectionMode === "weekly") {

      const currentStart = collectionShiftDate(
        todayDate,
        -((todayDate.getDay() + 1) % 7)
      );

      const endStart = collectionShiftDate(
        currentStart,
        collectionOffset * 56
      );

      const firstStart = collectionShiftDate(endStart, -49);

      periods = Array.from({ length: 8 }, (_, i) => {

        const start = collectionShiftDate(firstStart, i * 7);
        const end = collectionShiftDate(start, 6);
        const totals = collectionGetTotals(start, end);

        return {
          label: `W${i + 1}`,
          ...totals
        };

      });

      $("collectionPeriodLabel").textContent =
        `${collectionDateKey(firstStart)} – ${collectionDateKey(endStart)}`;

      $("collectionYearWrap").classList.add("hidden");
    }

    if (collectionMode === "monthly") {

      $("collectionYearWrap").classList.remove("hidden");

      periods = Array.from({ length: 12 }, (_, i) => {

        const start = new Date(collectionYear, i, 1);
        const end = new Date(collectionYear, i + 1, 0);
        const totals = collectionGetTotals(start, end);

        return {
          label: start.toLocaleDateString("en-GB", {
            month: "short"
          }),
          ...totals
        };

      });

      $("collectionPeriodLabel").textContent =
        String(collectionYear);
    }

    const totalCash = periods.reduce(
      (sum, p) => sum + p.cash, 0
    );

    const totalCredit = periods.reduce(
      (sum, p) => sum + p.credit, 0
    );

    const totalDue = periods.reduce(
      (sum, p) => sum + p.due, 0
    );

    const totalCollection = periods.reduce(
      (sum, p) => sum + p.total, 0
    );

    $("collectionMetricCash").textContent = money(totalCash);
    $("collectionMetricCredit").textContent = money(totalCredit);
    $("collectionMetricDue").textContent = money(totalDue);
    $("collectionMetricTotal").textContent = money(totalCollection);

    // GROUPED BAR CHART

    const maxValue = Math.max(
      ...periods.flatMap(p => [
        p.cash,
        p.credit,
        p.due
      ]),
      1
    );

    chart.innerHTML = `
      <div style="
        display:flex;
        align-items:center;
        justify-content:center;
        gap:14px;
        flex-wrap:wrap;
        margin-bottom:15px;
        font-size:11px;
      ">
        <span>■ Cash</span>
        <span style="color:#858585;">■ Credit</span>
        <span style="color:#c8c8c8;">■ Due Collection</span>
      </div>

      <div style="
        display:flex;
        align-items:flex-end;
        gap:5px;
        height:180px;
        padding:8px 2px 0;
        border-bottom:1px solid #ccc;
      ">

        ${periods.map(p => {

          const bars = [
            { value: p.cash, color: "#171717" },
            { value: p.credit, color: "#858585" },
            { value: p.due, color: "#c8c8c8" }
          ];

          return `
            <div style="
              flex:1;
              min-width:0;
              height:100%;
              display:flex;
              flex-direction:column;
              justify-content:flex-end;
              align-items:center;
            ">

              <div style="
                flex:1;
                width:100%;
                display:flex;
                align-items:flex-end;
                justify-content:center;
                gap:2px;
              ">

                ${bars.map(b => `
                  <div
                    title="${money(b.value)}"
                    style="
                      width:30%;
                      max-width:12px;
                      height:${Math.max(
                        b.value > 0 ? 2 : 0,
                        (b.value / maxValue) * 125
                      )}px;
                      background:${b.color};
                      border-radius:3px 3px 0 0;
                    "
                  ></div>
                `).join("")}

              </div>

              <span style="
                font-size:9px;
                color:#555;
                margin-top:6px;
                white-space:nowrap;
              ">${p.label}</span>

            </div>
          `;

        }).join("")}

      </div>
    `;

    const prev = $("collectionPrev");
    const next = $("collectionNext");

    if (prev) prev.disabled = false;

    if (next) {
      next.disabled =
        collectionMode === "monthly"
          ? collectionYear >= new Date().getFullYear()
          : collectionOffset >= 0;

      next.style.opacity = next.disabled ? "0.35" : "1";
    }

    if (prev) {
      prev.style.opacity = "1";
    }

  }

  function setCollectionMode(mode) {

    collectionMode = mode;
    collectionOffset = 0;

    ["daily", "weekly", "monthly"].forEach(name => {

      const button = $("collection" +
        name.charAt(0).toUpperCase() + name.slice(1) +
        "Tab");

      if (button) {
        button.classList.toggle("secondary", name !== mode);
      }

    });

    renderCollectionAnalysis();
  }

  $("collectionDailyTab")?.addEventListener("click", () =>
    setCollectionMode("daily")
  );

  $("collectionWeeklyTab")?.addEventListener("click", () =>
    setCollectionMode("weekly")
  );

  $("collectionMonthlyTab")?.addEventListener("click", () =>
    setCollectionMode("monthly")
  );

  $("collectionPrev")?.addEventListener("click", () => {

    if (collectionMode === "monthly") {
      collectionYear--;
      $("collectionYear").value = collectionYear;
    } else {
      collectionOffset--;
    }

    renderCollectionAnalysis();
  });

  $("collectionNext")?.addEventListener("click", () => {

    if (collectionMode === "monthly") {

      if (collectionYear < new Date().getFullYear()) {
        collectionYear++;
        $("collectionYear").value = collectionYear;
      }

    } else if (collectionOffset < 0) {
      collectionOffset++;
    }

    renderCollectionAnalysis();
  });

  const yearSelect = $("collectionYear");

  if (yearSelect) {

    const currentYear = new Date().getFullYear();

    for (
      let year = currentYear;
      year >= currentYear - 10;
      year--
    ) {
      const option = document.createElement("option");
      option.value = year;
      option.textContent = year;
      yearSelect.appendChild(option);
    }

    yearSelect.value = collectionYear;

    yearSelect.addEventListener("change", () => {
      collectionYear = Number(yearSelect.value);
      renderCollectionAnalysis();
    });

  }

  $("openAnalysisFromHome")?.addEventListener(
    "click",
    renderCollectionAnalysis
  );

})();



// ==========================================
// BUSINESS ANALYSIS: STOCK MOVEMENT ANALYSIS
// ==========================================

(() => {
  let stockMovementMode = "daily";
  let stockMovementOffset = 0;
  let stockMovementYear = new Date().getFullYear();
  let stockMovementMonth = new Date().getMonth();

  function smDateKey(date) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
  }

  function smParseDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function smShiftDate(date, days) {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
  }

  function smGetProductMovement(product, start, end) {
    const startKey = smDateKey(start);
    const endKey = smDateKey(end);

    const stockIn = restocks
      .filter(r =>
        r.productId === product.id &&
        r.date >= startKey &&
        r.date <= endKey
      )
      .reduce((sum, r) =>
        sum + Number(r.quantity || 0), 0
      );

    const stockOut = sales.reduce((sum, sale) => {
      if (
        !sale.date ||
        sale.date < startKey ||
        sale.date > endKey
      ) return sum;

      const quantity = getSaleItems(sale)
        .filter(item => item.productId === product.id)
        .reduce((total, item) =>
          total + Number(item.quantity || 0), 0
        );

      return sum + quantity;
    }, 0);

    return {
      stockIn,
      stockOut,
      net: stockIn - stockOut
    };
  }

  function smGetPeriod() {
    const todayDate = smParseDate(today());

    if (stockMovementMode === "daily") {
      const currentSaturday = smShiftDate(
        todayDate,
        -((todayDate.getDay() + 1) % 7)
      );

      const start = smShiftDate(
        currentSaturday,
        stockMovementOffset * 7
      );

      return {
        start,
        end: smShiftDate(start, 6)
      };
    }

    if (stockMovementMode === "weekly") {
      const start = new Date(
        stockMovementYear,
        stockMovementMonth,
        1
      );

      return {
        start,
        end: new Date(
          stockMovementYear,
          stockMovementMonth + 1,
          0
        )
      };
    }

    return {
      start: new Date(stockMovementYear, 0, 1),
      end: new Date(stockMovementYear, 11, 31)
    };
  }

  function renderStockMovementAnalysis() {
    const list = $("stockMovementProductList");
    if (!list) return;

    const { start, end } = smGetPeriod();

    $("stockMovementPeriodLabel").textContent =
      stockMovementMode === "daily"
        ? `${smDateKey(start)} – ${smDateKey(end)}`
        : stockMovementMode === "weekly"
          ? start.toLocaleDateString("en-US", {
              month: "long",
              year: "numeric"
            })
          : String(stockMovementYear);

    const movements = products.map(product => ({
      product,
      ...smGetProductMovement(product, start, end)
    }));

    const totalIn = movements.reduce(
      (sum, item) => sum + item.stockIn, 0
    );

    const totalOut = movements.reduce(
      (sum, item) => sum + item.stockOut, 0
    );

    const net = totalIn - totalOut;

    $("stockMovementMetricIn").textContent =
      totalIn.toLocaleString("en-BD") + " Units";

    $("stockMovementMetricOut").textContent =
      totalOut.toLocaleString("en-BD") + " Units";

    $("stockMovementMetricNet").textContent =
      `${net > 0 ? "+" : ""}${net.toLocaleString("en-BD")} Units`;

    if (!movements.length) {
      list.innerHTML =
        `<p class="muted">এখনো কোনো Product যোগ করা হয়নি।</p>`;
    } else {
      list.innerHTML = `
        <div style="
          width:100%;
          overflow-x:auto;
          border:1px solid #e5e5e5;
          border-radius:10px;
          background:#fff;
        ">
          <table style="
            width:100%;
            min-width:480px;
            border-collapse:collapse;
            font-size:12px;
          ">
            <thead>
              <tr style="background:#f3f3f3;">
                <th style="padding:12px 9px;text-align:left;">PRODUCT</th>
                <th style="padding:12px 9px;text-align:right;">STOCK IN</th>
                <th style="padding:12px 9px;text-align:right;">STOCK OUT</th>
                <th style="padding:12px 9px;text-align:right;">NET</th>
              </tr>
            </thead>
            <tbody>
              ${movements.map(item => {
                const name =
                  `${item.product.name || ""} — ${item.product.variant || ""}`;

                return `
                  <tr style="border-top:1px solid #eee;">
                    <td style="
                      padding:11px 9px;
                      text-align:left;
                      font-weight:650;
                      overflow-wrap:anywhere;
                    ">${esc(name)}</td>

                    <td style="padding:11px 9px;text-align:right;">
                      ${item.stockIn.toLocaleString("en-BD")}
                    </td>

                    <td style="padding:11px 9px;text-align:right;">
                      ${item.stockOut.toLocaleString("en-BD")}
                    </td>

                    <td style="
                      padding:11px 9px;
                      text-align:right;
                      font-weight:750;
                    ">
                      ${item.net > 0 ? "+" : ""}
                      ${item.net.toLocaleString("en-BD")}
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth();

    const next = $("stockMovementNext");

    if (next) {
      next.disabled =
        stockMovementMode === "monthly"
          ? stockMovementYear >= currentYear
          : stockMovementMode === "weekly"
            ? (
                stockMovementYear > currentYear ||
                (stockMovementYear === currentYear &&
                 stockMovementMonth >= currentMonth)
              )
            : stockMovementOffset >= 0;

      next.style.opacity = next.disabled ? "0.35" : "1";
    }

    const prev = $("stockMovementPrev");
    if (prev) {
      prev.disabled = false;
      prev.style.opacity = "1";
    }
  }

  function smUpdateSelectors() {
    $("stockMovementMonthWrap").classList.toggle(
      "hidden",
      stockMovementMode !== "weekly"
    );

    $("stockMovementYearWrap").classList.toggle(
      "hidden",
      stockMovementMode === "daily"
    );

    $("stockMovementMonth").value = stockMovementMonth;
    $("stockMovementYear").value = stockMovementYear;
  }

  function setStockMovementMode(mode) {
    stockMovementMode = mode;
    stockMovementOffset = 0;

    const modes = {
      daily: "stockMovementDailyTab",
      weekly: "stockMovementWeeklyTab",
      monthly: "stockMovementMonthlyTab"
    };

    Object.entries(modes).forEach(([key, id]) => {
      $(id)?.classList.toggle("secondary", key !== mode);
    });

    smUpdateSelectors();
    renderStockMovementAnalysis();
  }

  $("stockMovementDailyTab")?.addEventListener("click", () =>
    setStockMovementMode("daily")
  );

  $("stockMovementWeeklyTab")?.addEventListener("click", () =>
    setStockMovementMode("weekly")
  );

  $("stockMovementMonthlyTab")?.addEventListener("click", () =>
    setStockMovementMode("monthly")
  );

  $("stockMovementPrev")?.addEventListener("click", () => {
    if (stockMovementMode === "monthly") {
      stockMovementYear--;
    } else if (stockMovementMode === "weekly") {
      const date = new Date(
        stockMovementYear,
        stockMovementMonth - 1,
        1
      );

      stockMovementYear = date.getFullYear();
      stockMovementMonth = date.getMonth();
    } else {
      stockMovementOffset--;
    }

    smUpdateSelectors();
    renderStockMovementAnalysis();
  });

  $("stockMovementNext")?.addEventListener("click", () => {
    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth();

    if (stockMovementMode === "monthly") {
      if (stockMovementYear < currentYear) {
        stockMovementYear++;
      }
    } else if (stockMovementMode === "weekly") {
      if (
        stockMovementYear < currentYear ||
        (stockMovementYear === currentYear &&
         stockMovementMonth < currentMonth)
      ) {
        const date = new Date(
          stockMovementYear,
          stockMovementMonth + 1,
          1
        );

        stockMovementYear = date.getFullYear();
        stockMovementMonth = date.getMonth();
      }
    } else if (stockMovementOffset < 0) {
      stockMovementOffset++;
    }

    smUpdateSelectors();
    renderStockMovementAnalysis();
  });

  const monthSelect = $("stockMovementMonth");

  if (monthSelect) {
    monthSelect.innerHTML = Array.from(
      { length: 12 },
      (_, i) => {
        const date = new Date(2020, i, 1);
        return `<option value="${i}">${date.toLocaleDateString(
          "en-US", { month: "long" }
        )}</option>`;
      }
    ).join("");

    monthSelect.value = stockMovementMonth;

    monthSelect.addEventListener("change", () => {
      stockMovementMonth = Number(monthSelect.value);
      renderStockMovementAnalysis();
    });
  }

  const yearSelect = $("stockMovementYear");

  if (yearSelect) {
    const currentYear = new Date().getFullYear();

    yearSelect.innerHTML = Array.from(
      { length: 11 },
      (_, i) => currentYear - i
    ).map(year =>
      `<option value="${year}">${year}</option>`
    ).join("");

    yearSelect.value = stockMovementYear;

    yearSelect.addEventListener("change", () => {
      stockMovementYear = Number(yearSelect.value);
      renderStockMovementAnalysis();
    });
  }

  $("openAnalysisFromHome")?.addEventListener(
    "click",
    renderStockMovementAnalysis
  );

  smUpdateSelectors();
  renderStockMovementAnalysis();
})();


                                            

 // ==========================================
 // BUSINESS ANALYSIS: STOCK TURNOVER ANALYSIS
 // ==========================================

(() => {
  let stockTurnoverMode = "daily";
  let stockTurnoverOffset = 0;
  let stockTurnoverYear = new Date().getFullYear();
  let stockTurnoverMonth = new Date().getMonth();

  function stDateKey(date) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
  }

  function stParseDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function stShiftDate(date, days) {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
  }

  function stGetPeriod() {
    const now = stParseDate(today());

    if (stockTurnoverMode === "daily") {
      const currentSaturday = stShiftDate(
        now,
        -((now.getDay() + 1) % 7)
      );

      const start = stShiftDate(
        currentSaturday,
        stockTurnoverOffset * 7
      );

      return {
        start,
        end: stShiftDate(start, 6)
      };
    }

    if (stockTurnoverMode === "weekly") {
      return {
        start: new Date(
          stockTurnoverYear,
          stockTurnoverMonth,
          1
        ),
        end: new Date(
          stockTurnoverYear,
          stockTurnoverMonth + 1,
          0
        )
      };
    }

    return {
      start: new Date(stockTurnoverYear, 0, 1),
      end: new Date(stockTurnoverYear, 11, 31)
    };
  }

  function stGetProductId(item) {
    return String(item.productId || item.product || item.id || "");
  }

  function stGetQuantity(item) {
    return Number(item.quantity || item.qty || 0);
  }

  function stCalculate(start, end) {
    const startKey = stDateKey(start);
    const endKey = stDateKey(end);
    const totalDays = Math.round(
      (end - start) / 86400000
    ) + 1;

    let totalSold = 0;
    let totalAverage = 0;
    const rows = [];

    products.forEach(product => {
      const pid = String(product.id);
      const opening = Number(product.opening || 0);

      const productRestocks = restocks.filter(r =>
        String(r.productId || r.product) === pid &&
        r.date <= endKey
      );

      const productSales = sales.filter(s =>
        s.date && s.date <= endKey
      );

      const restockByDate = {};
      productRestocks.forEach(r => {
        if (r.date) {
          restockByDate[r.date] =
            (restockByDate[r.date] || 0) +
            Number(r.quantity || r.qty || 0);
        }
      });

      const soldByDate = {};

      productSales.forEach(sale => {
        if (sale.date < startKey) return;

        getSaleItems(sale).forEach(item => {
          if (stGetProductId(item) === pid) {
            soldByDate[sale.date] =
              (soldByDate[sale.date] || 0) +
              stGetQuantity(item);
          }
        });
      });

      const earlierRestocks = productRestocks
        .filter(r => r.date < startKey)
        .reduce((sum, r) =>
          sum + Number(r.quantity || r.qty || 0), 0
        );

      const earlierSales = productSales
        .filter(s => s.date < startKey)
        .reduce((sum, sale) => {
          return sum + getSaleItems(sale).reduce(
            (itemSum, item) =>
              itemSum +
              (stGetProductId(item) === pid
                ? stGetQuantity(item)
                : 0),
            0
          );
        }, 0);

      let stock = opening + earlierRestocks - earlierSales;
      let stockTotal = 0;
      let unitsSold = 0;

      for (let i = 0; i < totalDays; i++) {
        const day = stDateKey(stShiftDate(start, i));

        stock += Number(restockByDate[day] || 0);
        stock -= Number(soldByDate[day] || 0);

        stockTotal += stock;
        unitsSold += Number(soldByDate[day] || 0);
      }

      const average = stockTotal / totalDays;
      const turnover = average > 0
        ? unitsSold / average
        : 0;

      const inventoryDays = turnover > 0
        ? totalDays / turnover
        : 0;

      totalSold += unitsSold;
      totalAverage += average;

      rows.push({
        name: product.name || "Unnamed Product",
        variant: product.variant || "",
        sold: unitsSold,
        average,
        turnover,
        days: inventoryDays
      });
    });

    const overallTurnover = totalAverage > 0
      ? totalSold / totalAverage
      : 0;

    return {
      totalSold,
      average: totalAverage,
      turnover: overallTurnover,
      days: overallTurnover > 0
        ? totalDays / overallTurnover
        : 0,
      rows: rows.sort((a, b) => b.turnover - a.turnover)
    };
  }

  function renderStockTurnoverAnalysis() {
    const list = $("stockTurnoverProductList");
    if (!list) return;

    const { start, end } = stGetPeriod();
    const data = stCalculate(start, end);

    $("stockTurnoverPeriodLabel").textContent =
      stockTurnoverMode === "daily"
        ? `${stDateKey(start)} – ${stDateKey(end)}`
        : stockTurnoverMode === "weekly"
          ? start.toLocaleDateString("en-US", {
              month: "long",
              year: "numeric"
            })
          : String(stockTurnoverYear);

    $("stockTurnoverMetricSold").textContent =
      data.totalSold.toLocaleString("en-BD");

    $("stockTurnoverMetricAverage").textContent =
      data.average.toFixed(2);

    $("stockTurnoverMetricRate").textContent =
      data.turnover.toFixed(2) + "×";

    $("stockTurnoverMetricDays").textContent =
      data.days > 0
        ? data.days.toFixed(1) + " days"
        : "—";

    if (!data.rows.length) {
      list.innerHTML =
        `<p class="muted">No products available.</p>`;
    } else {
      list.innerHTML = `
        <div style="width:100%;overflow-x:auto;border:1px solid #e5e5e5;border-radius:10px;background:#fff;">
          <table style="width:100%;min-width:520px;border-collapse:collapse;font-size:12px;">
            <thead>
              <tr style="background:#f3f3f3;">
                <th style="padding:12px 9px;text-align:left;">PRODUCT</th>
                <th style="padding:12px 9px;text-align:right;">UNITS SOLD</th>
                <th style="padding:12px 9px;text-align:right;">AVG. STOCK</th>
                <th style="padding:12px 9px;text-align:right;">TURNOVER</th>
                <th style="padding:12px 9px;text-align:right;">DAYS</th>
              </tr>
            </thead>
            <tbody>
              ${data.rows.map(p => `
                <tr style="border-top:1px solid #eee;">
                  <td style="padding:11px 9px;font-weight:650;">
                    ${esc(p.name)}${p.variant ? " — " + esc(p.variant) : ""}
                  </td>
                  <td style="padding:11px 9px;text-align:right;">
                    ${p.sold.toLocaleString("en-BD")}
                  </td>
                  <td style="padding:11px 9px;text-align:right;">
                    ${p.average.toFixed(2)}
                  </td>
                  <td style="padding:11px 9px;text-align:right;">
                    ${p.turnover.toFixed(2)}×
                  </td>
                  <td style="padding:11px 9px;text-align:right;">
                    ${p.days > 0 ? p.days.toFixed(1) : "—"}
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth();

    const next = $("stockTurnoverNext");

    if (next) {
      next.disabled =
        stockTurnoverMode === "monthly"
          ? stockTurnoverYear >= currentYear
          : stockTurnoverMode === "weekly"
            ? (
                stockTurnoverYear > currentYear ||
                (stockTurnoverYear === currentYear &&
                 stockTurnoverMonth >= currentMonth)
              )
            : stockTurnoverOffset >= 0;

      next.style.opacity = next.disabled ? "0.35" : "1";
    }

    const prev = $("stockTurnoverPrev");
    if (prev) {
      prev.disabled = false;
      prev.style.opacity = "1";
    }
  }

  function stUpdateSelectors() {
    $("stockTurnoverMonthWrap").classList.toggle(
      "hidden",
      stockTurnoverMode !== "weekly"
    );

    $("stockTurnoverYearWrap").classList.toggle(
      "hidden",
      stockTurnoverMode === "daily"
    );

    $("stockTurnoverMonth").value = stockTurnoverMonth;
    $("stockTurnoverYear").value = stockTurnoverYear;
  }

  function setStockTurnoverMode(mode) {
    stockTurnoverMode = mode;
    stockTurnoverOffset = 0;

    const modes = {
      daily: "stockTurnoverDailyTab",
      weekly: "stockTurnoverWeeklyTab",
      monthly: "stockTurnoverMonthlyTab"
    };

    Object.entries(modes).forEach(([key, id]) => {
      $(id)?.classList.toggle("secondary", key !== mode);
    });

    stUpdateSelectors();
    renderStockTurnoverAnalysis();
  }

  $("stockTurnoverDailyTab")?.addEventListener("click", () =>
    setStockTurnoverMode("daily")
  );

  $("stockTurnoverWeeklyTab")?.addEventListener("click", () =>
    setStockTurnoverMode("weekly")
  );

  $("stockTurnoverMonthlyTab")?.addEventListener("click", () =>
    setStockTurnoverMode("monthly")
  );

  $("stockTurnoverPrev")?.addEventListener("click", () => {
    if (stockTurnoverMode === "monthly") {
      stockTurnoverYear--;
    } else if (stockTurnoverMode === "weekly") {
      const date = new Date(
        stockTurnoverYear,
        stockTurnoverMonth - 1,
        1
      );

      stockTurnoverYear = date.getFullYear();
      stockTurnoverMonth = date.getMonth();
    } else {
      stockTurnoverOffset--;
    }

    stUpdateSelectors();
    renderStockTurnoverAnalysis();
  });

  $("stockTurnoverNext")?.addEventListener("click", () => {
    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth();

    if (stockTurnoverMode === "monthly") {
      if (stockTurnoverYear < currentYear) {
        stockTurnoverYear++;
      }
    } else if (stockTurnoverMode === "weekly") {
      if (
        stockTurnoverYear < currentYear ||
        (stockTurnoverYear === currentYear &&
         stockTurnoverMonth < currentMonth)
      ) {
        const date = new Date(
          stockTurnoverYear,
          stockTurnoverMonth + 1,
          1
        );

        stockTurnoverYear = date.getFullYear();
        stockTurnoverMonth = date.getMonth();
      }
    } else if (stockTurnoverOffset < 0) {
      stockTurnoverOffset++;
    }

    stUpdateSelectors();
    renderStockTurnoverAnalysis();
  });

  const monthSelect = $("stockTurnoverMonth");

  if (monthSelect) {
    monthSelect.innerHTML = Array.from(
      { length: 12 },
      (_, i) => {
        const date = new Date(2020, i, 1);
        return `<option value="${i}">${date.toLocaleDateString(
          "en-US", { month: "long" }
        )}</option>`;
      }
    ).join("");

    monthSelect.value = stockTurnoverMonth;

    monthSelect.addEventListener("change", () => {
      stockTurnoverMonth = Number(monthSelect.value);
      renderStockTurnoverAnalysis();
    });
  }

  const yearSelect = $("stockTurnoverYear");

  if (yearSelect) {
    const currentYear = new Date().getFullYear();

    yearSelect.innerHTML = Array.from(
      { length: 11 },
      (_, i) => currentYear - i
    ).map(year =>
      `<option value="${year}">${year}</option>`
    ).join("");

    yearSelect.value = stockTurnoverYear;

    yearSelect.addEventListener("change", () => {
      stockTurnoverYear = Number(yearSelect.value);
      renderStockTurnoverAnalysis();
    });
  }

  $("openAnalysisFromHome")?.addEventListener(
    "click",
    renderStockTurnoverAnalysis
  );

  stUpdateSelectors();
  renderStockTurnoverAnalysis();
})();
        




// ==========================================
// SERVICE WORKER
// ==========================================

if ("serviceWorker" in navigator) {

  window.addEventListener("load", () => {

    navigator.serviceWorker
      .register("./sw.js")
      .catch(e =>
        console.warn("Service Worker:", e)
      );

  });

}
