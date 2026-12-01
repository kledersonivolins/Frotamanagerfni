# FrotaManager FNI — APK do sistema completo

App Android (Capacitor) que abre **https://industriafni.netlify.app** em tela cheia, com ícone próprio.
Como carrega o site, cada publicação na `main` já aparece no app, sem gerar APK novo.

Adaptações nativas em `MainActivity.java` (script `PONTE_JS` injetado no site):
- **Downloads** (Excel, CSV, backup) → salvos em `Downloads/FrotaManager` e abertos no app do celular.
- **Impressão / PDF** (`window.open` + `window.print`) → impressão do Android, com "Salvar como PDF".
- **Links externos** (WhatsApp etc.) → abertos no app correspondente.
- Sem internet → página `www/offline.html`.

Gerar o APK: workflow **Sistema Android (APK)** no GitHub Actions (artefato `FrotaManager-FNI-APK`), ou localmente:

```bash
npm install && npx cap sync android && cd android && ./gradlew assembleDebug
```
