
(() => {
  const manifest = document.createElement("link");
  manifest.rel = "manifest";
  manifest.href = "/manifest.webmanifest";
  document.head.appendChild(manifest);

  const style = document.createElement("style");
  style.textContent = `
    #installAppBtn {
      background: linear-gradient(135deg, #1677ff, #00b7ff);
      color: white;
      border: 0;
      border-radius: 10px;
      padding: 10px 14px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
      margin-left: 10px;
      white-space: nowrap;
    }
    #installAppBtn:active { transform: scale(.96); }
    #installAppBtn.installed { background: #176b45; }
    #pwaMessage {
      position: fixed;
      z-index: 99999;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%);
      width: min(90%, 360px);
      padding: 17px;
      border-radius: 14px;
      background: #101b2d;
      color: white;
      border: 1px solid #29405f;
      box-shadow: 0 10px 35px #0008;
      font: 14px Arial, sans-serif;
      line-height: 1.5;
    }
    #pwaMessage button {
      margin-top: 12px;
      padding: 9px 14px;
      border: 0;
      border-radius: 8px;
      background: #1677ff;
      color: white;
      font-weight: bold;
    }
  `;
  document.head.appendChild(style);

  const button = document.createElement("button");
  button.id = "installAppBtn";
  button.textContent = "↓ Instalar aplicativo";
  button.type = "button";

  const actions = document.querySelector(".top-actions");
  if (actions) actions.appendChild(button);

  let installPrompt = null;

  function showMessage(message) {
    document.getElementById("pwaMessage")?.remove();

    const box = document.createElement("div");
    box.id = "pwaMessage";
    box.textContent = message;

    const close = document.createElement("button");
    close.textContent = "Entendi";
    close.onclick = () => box.remove();

    box.appendChild(document.createElement("br"));
    box.appendChild(close);
    document.body.appendChild(box);
  }

  function isInstalled() {
    return window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
  }

  function updateButton() {
    if (isInstalled()) {
      button.textContent = "✓ Aplicativo instalado";
      button.classList.add("installed");
    }
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    updateButton();
    showMessage("SkyRadar instalado com sucesso!");
  });

  button.addEventListener("click", async () => {
    if (isInstalled()) {
      showMessage("O SkyRadar já está instalado no seu dispositivo.");
      return;
    }

    if (installPrompt) {
      installPrompt.prompt();
      const result = await installPrompt.userChoice;
      installPrompt = null;

      if (result.outcome === "accepted") {
        showMessage("Instalação do SkyRadar iniciada!");
      }
      return;
    }

    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

    if (isIOS) {
      showMessage(
        'Para instalar no iPhone: toque em Compartilhar e depois em "Adicionar à Tela de Início".'
      );
    } else {
      showMessage(
        'Para instalar: abra o menu do navegador (⋮) e escolha "Instalar aplicativo" ou "Adicionar à tela inicial".'
      );
    }
  });

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js")
        .catch(error => console.error("Erro ao registrar aplicativo:", error));
    });
  }

  updateButton();
})();
