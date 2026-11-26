
(() => {
  const $ = (id) => document.getElementById(id);

  const intro = $("intro");
  const arScreen = $("arScreen");
  const shareScreen = $("shareScreen");
  const scene = $("arScene");
  const target = $("tareqTarget");

  let arStarted = false;

  function show(screen) {
    [intro, arScreen, shareScreen].forEach((item) => {
      item.classList.add("hidden");
    });
    screen.classList.remove("hidden");
  }

  function waitForScene() {
    if (scene.hasLoaded) return Promise.resolve();

    return new Promise((resolve) => {
      scene.addEventListener("loaded", resolve, { once: true });
    });
  }

  // MindAR readiness
  scene.addEventListener("arReady", () => {
    $("status").textContent =
      "الكاميرا تعمل! وجّهها نحو لوحة طارق 📸";
    $("instruction").textContent =
      "ابحث عن صورة طارق أمامك.";
  });

  // Show the real error
  scene.addEventListener("arError", (event) => {
    console.error("MindAR error:", event.detail);

    const reason =
      event.detail?.error || "خطأ غير معروف";

    $("status").textContent =
      "حدث خطأ أثناء تشغيل AR: " + reason;
  });

  // Start AR
  $("startButton").addEventListener("click", async () => {
    show(arScreen);
    $("status").textContent = "جاري تشغيل الكاميرا...";

    try {
      await waitForScene();

      const arSystem =
        scene.systems["mindar-image-system"];

      if (!arSystem) {
        throw new Error("MindAR system not found");
      }

      await arSystem.start();
      arStarted = true;

    } catch (error) {
      console.error("Camera startup error:", error);

      $("status").textContent =
        "فشل التشغيل: " + error.message;
    }
  });

  // Image found
  target.addEventListener("targetFound", () => {
    $("status").textContent = "لقيتك! أهلاً بالمبدع 👋";
    $("instruction").textContent =
      "طارق صار جاهز يسألك!";
    $("questionButton").disabled = false;
  });

  // Image lost
  target.addEventListener("targetLost", () => {
    $("status").textContent =
      "وجّه الكاميرا نحو صورة طارق";
    $("questionButton").disabled = true;
  });

  // Ask Tareq
  $("questionButton").addEventListener("click", () => {
    show(shareScreen);
  });

  // Stop AR
  $("closeButton").addEventListener("click", () => {
    if (arStarted) {
      scene.systems["mindar-image-system"].stop();
      arStarted = false;
    }

    show(intro);
  });

  $("backButton").addEventListener("click", () => {
    show(arScreen);
  });

  // Character counter
  $("idea").addEventListener("input", (event) => {
    $("count").textContent = event.target.value.length;
  });

  // Submit idea
  $("sendButton").addEventListener("click", async () => {
    const idea = $("idea").value.trim();
    const message = $("formMessage");

    if (!idea) {
      message.textContent = "اكتب فكرتك أولاً 😊";
      return;
    }

    const endpoint = window.TAREQ_CONFIG.submitUrl;

    if (!endpoint) {
      message.textContent =
        "النموذج جاهز، لكن لم نربط Google Sheets بعد.";
      return;
    }

    $("sendButton").disabled = true;
    message.textContent = "عم نرسل فكرتك...";

    try {
      await fetch(endpoint, {
        method: "POST",
        mode: "no-cors",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({ idea })
      });

      message.textContent =
        "شكراً يا مبدع! 💙";

      $("idea").value = "";
      $("count").textContent = "0";

    } catch (error) {
      console.error(error);
      message.textContent =
        "ما قدرنا نرسل المشاركة. حاول مرة ثانية.";

    } finally {
      $("sendButton").disabled = false;
    }
  });
})();
