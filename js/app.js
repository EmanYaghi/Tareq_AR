(() => {
  const $ = (id) => document.getElementById(id);
  const intro = $("intro"), arScreen = $("arScreen"), shareScreen = $("shareScreen");
  const scene = $("arScene"), target = $("tareqTarget");
  let arStarted = false, targetVisible = false;

  function show(screen) {
    [intro, arScreen, shareScreen].forEach(x => x.classList.add("hidden"));
    screen.classList.remove("hidden");
  }

  $("startButton").addEventListener("click", async () => {
    show(arScreen);
    if (!arStarted) {
      try {
        const arSystem = scene.systems["mindar-image-system"];
        
        if (!arSystem) {
          throw new Error("MindAR system not found");
        }
        
        await arSystem.start();
                
        arStarted = true;
      } catch (error) {
        $("status").textContent = "تعذّر تشغيل الكاميرا. تأكد من HTTPS واسمح باستخدام الكاميرا.";
        console.error(error);
      }
    }
  });

  target.addEventListener("targetFound", async () => {
    targetVisible = true;
    $("status").textContent = "لقيتك! أهلاً بالمبدع 👋";
    $("instruction").textContent = "طارق صار جاهز يسألك!";
    $("questionButton").disabled = false;
  });

  target.addEventListener("targetLost", () => {
    targetVisible = false;
    $("status").textContent = "وجّه الكاميرا نحو صورة طارق";
    $("questionButton").disabled = true;
  });

  $("questionButton").addEventListener("click", async () => {
    $("status").textContent = "طارق عنده سؤال إلك 💡";
    show(shareScreen);
  });

  $("closeButton").addEventListener("click", () => {
    if (arStarted) scene.systems["mindar-image-system"].stop();
    arStarted = false;
    show(intro);
  });

  $("backButton").addEventListener("click", () => show(arScreen));

  $("idea").addEventListener("input", (e) => {
    $("count").textContent = e.target.value.length;
  });

  $("sendButton").addEventListener("click", async () => {
    const idea = $("idea").value.trim();
    const message = $("formMessage");
    if (!idea) { message.textContent = "اكتب فكرتك أولاً 😊"; return; }
    if (idea.length > 140) return;

    const endpoint = window.TAREQ_CONFIG.submitUrl;
    if (!endpoint) {
      message.textContent = "النموذج جاهز، لكن لم نربط Google Sheets بعد.";
      return;
    }

    $("sendButton").disabled = true;
    message.textContent = "عم نرسل فكرتك...";
    try {
      await fetch(endpoint, {
        method: "POST",
        mode: "no-cors",
        headers: {"Content-Type":"application/x-www-form-urlencoded"},
        body: new URLSearchParams({idea})
      });
      message.textContent = "شكراً يا مبدع! وصلت مشاركتك 💙";
      $("idea").value = "";
      $("count").textContent = "0";
    } catch (error) {
      message.textContent = "ما قدرنا نرسل المشاركة. حاول مرة ثانية.";
      console.error(error);
    } finally {
      $("sendButton").disabled = false;
    }
  });
})();
