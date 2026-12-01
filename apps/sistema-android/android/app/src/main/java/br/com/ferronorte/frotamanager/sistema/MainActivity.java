package br.com.ferronorte.frotamanager.sistema;

import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.view.View;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.BridgeActivity;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.Collections;

/**
 * Abre o FrotaManager FNI (site) dentro do app e adapta o que o WebView não faz sozinho:
 *  - downloads (Excel/CSV/backup gerados no navegador) → salvos em Downloads e abertos;
 *  - impressão / PDF (janelas window.open + window.print) → impressão do Android ("Salvar como PDF").
 */
public class MainActivity extends BridgeActivity {

    static final String SITE = "https://industriafni.netlify.app";

    // Script injetado no site: intercepta downloads, impressão e links externos.
    static final String PONTE_JS =
        "(function(){if(window.__fmAndroid)return;window.__fmAndroid=1;var A=window.FMAndroid;if(!A)return;" +
        "var blobs={};var oc=URL.createObjectURL;URL.createObjectURL=function(b){var u=oc.call(URL,b);try{if(b instanceof Blob)blobs[u]=b;}catch(e){}return u;};" +
        "function salvar(b,n){var r=new FileReader();r.onload=function(){var s=String(r.result);A.saveFile(s.slice(s.indexOf(',')+1),n||'arquivo',b.type||'application/octet-stream');};r.readAsDataURL(b);}" +
        "function link(a){if(!a||!a.href)return false;var n=a.getAttribute('download');if(n===null)return false;" +
        "if(a.href.indexOf('blob:')===0){var b=blobs[a.href];if(b){salvar(b,n);}else{fetch(a.href).then(function(r){return r.blob();}).then(function(b){salvar(b,n);});}return true;}" +
        "if(a.href.indexOf('data:')===0){fetch(a.href).then(function(r){return r.blob();}).then(function(b){salvar(b,n);});return true;}return false;}" +
        "var ck=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(link(this))return;return ck.call(this);};" +
        "document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[download]');if(a&&link(a))e.preventDefault();},true);" +
        "window.print=function(){A.printHtml('<!DOCTYPE html>'+document.documentElement.outerHTML,document.title||'FrotaManager');};" +
        "var wo=window.open;window.open=function(url,alvo,feat){" +
        "if(url&&url!=='about:blank'){try{var u=new URL(url,location.href);if(u.origin!==location.origin){A.openExternal(u.href);return null;}}catch(e){}return wo.apply(window,arguments);}" +
        "var html='',titulo='FrotaManager',enviado=false;function enviar(){if(enviado)return;enviado=true;var m=/<title>([^<]*)<\\/title>/i.exec(html);if(m)titulo=m[1];setTimeout(function(){A.printHtml(html,titulo);},50);}" +
        "var j={closed:false,opener:window,location:{href:'about:blank'},document:{write:function(s){html+=s;},writeln:function(s){html+=s+'\\n';},open:function(){html='';},close:enviar,title:''}," +
        "print:enviar,close:function(){j.closed=true;},focus:function(){},blur:function(){},addEventListener:function(){},removeEventListener:function(){}};return j;};" +
        "})();";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        ajustarBarrasDoSistema();
        WebView wv = getBridge().getWebView();
        wv.addJavascriptInterface(new Ponte(this), "FMAndroid");
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(wv, PONTE_JS, Collections.singleton(SITE));
        }
    }

    /**
     * O site usa a tela inteira (viewport-fit=cover); no Android 15+ o app é "edge-to-edge" e o conteúdo
     * ficava por baixo da barra de status e dos botões de navegação. Aqui o app reserva esse espaço
     * (e o do teclado), com a cor do fundo do sistema e ícones escuros nas barras.
     */
    private void ajustarBarrasDoSistema() {
        View raiz = getWindow().getDecorView();
        raiz.setBackgroundColor(Color.parseColor("#EDEAE3"));
        WindowInsetsControllerCompat ctl = WindowCompat.getInsetsController(getWindow(), raiz);
        ctl.setAppearanceLightStatusBars(true);
        ctl.setAppearanceLightNavigationBars(true);
        ViewCompat.setOnApplyWindowInsetsListener(raiz, (v, insets) -> {
            Insets barras = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets teclado = insets.getInsets(WindowInsetsCompat.Type.ime());
            v.setPadding(barras.left, barras.top, barras.right, Math.max(barras.bottom, teclado.bottom));
            // o site não precisa mais descontar as barras (env(safe-area-inset-*) = 0)
            return new WindowInsetsCompat.Builder(insets)
                .setInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(), Insets.of(0, 0, 0, 0))
                .setInsets(WindowInsetsCompat.Type.ime(), Insets.of(0, 0, 0, 0))
                .build();
        });
        raiz.requestApplyInsets();
    }

    /** Também injeta depois do carregamento (WebViews antigos sem DOCUMENT_START_SCRIPT). */
    @Override
    public void onResume() {
        super.onResume();
        WebView wv = getBridge().getWebView();
        wv.postDelayed(() -> wv.evaluateJavascript(PONTE_JS, null), 1500);
    }

    class Ponte {
        private final Context ctx;
        Ponte(Context ctx) { this.ctx = ctx; }

        @JavascriptInterface
        public void saveFile(String base64, String nome, String mime) {
            try {
                byte[] dados = Base64.decode(base64, Base64.DEFAULT);
                String arquivo = nome.replaceAll("[\\\\/:*?\"<>|]", "_");
                Uri uri;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.Downloads.DISPLAY_NAME, arquivo);
                    cv.put(MediaStore.Downloads.MIME_TYPE, mime);
                    cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/FrotaManager");
                    uri = ctx.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) throw new IllegalStateException("sem acesso a Downloads");
                    try (OutputStream os = ctx.getContentResolver().openOutputStream(uri)) { os.write(dados); }
                } else {
                    File pasta = new File(ctx.getCacheDir(), "downloads");
                    pasta.mkdirs();
                    File f = new File(pasta, arquivo);
                    try (FileOutputStream os = new FileOutputStream(f)) { os.write(dados); }
                    uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", f);
                }
                final Uri final_uri = uri;
                runOnUiThread(() -> {
                    Toast.makeText(ctx, "Arquivo salvo em Downloads/FrotaManager: " + arquivo, Toast.LENGTH_LONG).show();
                    try {
                        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(final_uri, mime)
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(Intent.createChooser(i, "Abrir " + arquivo));
                    } catch (Exception ignorado) { }
                });
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(ctx, "Não foi possível salvar o arquivo: " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        }

        @JavascriptInterface
        public void printHtml(String html, String titulo) {
            runOnUiThread(() -> {
                WebView pw = new WebView(ctx);
                pw.getSettings().setJavaScriptEnabled(true);
                pw.setWebViewClient(new WebViewClient() {
                    boolean feito = false;
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (feito) return;
                        feito = true;
                        PrintManager pm = (PrintManager) ctx.getSystemService(Context.PRINT_SERVICE);
                        String nome = (titulo == null || titulo.isEmpty()) ? "FrotaManager" : titulo;
                        PrintDocumentAdapter ad = view.createPrintDocumentAdapter(nome);
                        pm.print(nome, ad, new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
                    }
                });
                pw.loadDataWithBaseURL(SITE + "/", html, "text/html", "UTF-8", null);
            });
        }

        @JavascriptInterface
        public void openExternal(String url) {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                } catch (Exception e) {
                    Toast.makeText(ctx, "Não há app para abrir este link", Toast.LENGTH_SHORT).show();
                }
            });
        }
    }
}
