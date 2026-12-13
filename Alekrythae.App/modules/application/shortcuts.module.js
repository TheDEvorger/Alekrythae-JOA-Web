(function registerShortcutModule(){
"use strict";
const app=window.Alekrythae;if(!app)throw new Error("Alekrythae orkestratörü bulunamadı");
const plain=e=>!e?.altKey&&!e?.ctrlKey&&!e?.metaKey&&!e?.shiftKey;
const fn=e=>{const c=String(e?.code||e?.key||"");if(["F1","F2","F3","F4"].includes(c))return c;const n=Number(e?.keyCode);return n===112?"F1":n===113?"F2":n===114?"F3":n===115?"F4":"";};
const quoteMenuKey=e=>!e?.ctrlKey&&!e?.altKey&&!e?.metaKey&&(
 e?.key==='"'||e?.key==="é"||e?.key==="²"||
 e?.code==="Quote"||e?.code==="Backquote"||
 (e?.code==="Digit2"&&e?.shiftKey)||
 Number(e?.keyCode)===222||Number(e?.keyCode)===192
);
const editable=e=>{const t=e?.target;return !!(t&&((t.matches&&t.matches("input,textarea,select"))||t.isContentEditable));};
const blocked=()=>{try{return window.__alekHasHardBlockingWindow?.()===true;}catch(_){return false;}};
const dismissSoft=()=>{try{window.__alekDismissPrimaryNavigationOverlays?.();}catch(_){}};
// Kısayol listesi açıkken listedeki bir tuşa basılırsa liste kapanır ve kısayol çalışır.
const GUIDE_KEYS=new Set(["t","k","m","c","g","delete"]);
const guideKey=e=>!e.repeat&&(plain(e)?fn(e)==="F1"||GUIDE_KEYS.has(String(e.key).toLowerCase()):
 e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.code==="KeyG");
const consume=e=>{e.preventDefault();e.stopPropagation();e.stopImmediatePropagation?.();};
let lastKey="",lastAt=0;
app.registerModule({
 id:"application.shortcuts",order:20,
 async start({eventBus}){
  window.__ALEK_WORLD_MAP_SHORTCUT_OWNED__=true;
  this.onKeyDown=e=>{
   const editing=editable(e);
   // R54: Tab ile odak dolaşımı ve tırnak/backquote yüzey değiştiricisi tamamen
   // kapalıdır. Türkçe Q klavyede küçük i fiziksel olarak Quote kodu üretir;
   // gerçek bir yazı alanındayken bu kod normal karakter girişi olarak bırakılır.
   if(e.key==="Tab"||e.code==="Tab"||(!editing&&quoteMenuKey(e))){consume(e);return;}
   // R18 sözleşmesi: Esc bir ANA MENÜ tuşu değildir. Yalnız açık geçici pencereyi
   // kapatır. Geçici pencere yoksa Esc ana yüzey üzerinde tüketilir ve hiçbir yere gitmez.
   if(e.key==="Escape"){
    if(window.__alekCancelMoonFarewell?.(e)===true){consume(e);return;}
    if(document.querySelector(".shortcut-atlas-shade")){consume(e);window.__alekCloseShortcutHelp?.();return;}
    if(document.querySelector(".alek-emoji-keyboard")){
     consume(e);window.__alekCloseEmojiKeyboard?.();return;
    }
   if(document.querySelector(".taxonomy-circle-shade.r70")){
     consume(e);window.__alekCloseJoATaxonomy?.();return;
    }
    // JoA kendi geçici durumlarını (rota, seçim, çekmece, palet ve yerleştirme)
    // öncelik sırasıyla kapatır. Esc burada tüketilirse JoA listener'ı olayı hiç
    // göremez ve geçici durum açık kaldığı için ana yüzey geçişleri de kilitlenir.
    if(document.querySelector(".joa-world-shell"))return;
    if(blocked())return; // Kağıt/modal/drawer/palet kendi Esc işleyicisine ulaşsın.
    if(window.__alekIsAnyPrimarySurfaceOpen?.()||window.__alekCurrentPrimarySurface){consume(e);return;}
    return;
   }

   if(document.querySelector(".shortcut-atlas-shade")){
    if(!guideKey(e)){if(fn(e))consume(e);return;}
    window.__alekCloseShortcutHelp?.();
   }
   // Açık kağıt veya modal kapanmadan çıkış sahnesi başlamaz.
   // Önce ESC ile açık pencere kapanır, sonra ana menü kısayolları yeniden etkinleşir.
   if(blocked()){
    if((!editing&&quoteMenuKey(e))||fn(e)){consume(e);}
    return;
   }

   if(!plain(e))return;
   if(!editing&&!e.repeat&&String(e.key).toLowerCase()==="t"){
    if(window.__alekOpenStoryClock?.()){consume(e);}return;
   }
   const k=fn(e);if(!k)return;
   consume(e);if(k!=="F1")return;dismissSoft();
   const now=performance.now();
   if(e.repeat||(lastKey===k&&now-lastAt<180))return;
   lastKey=k;lastAt=now;

   if(k==="F1"){void window.__alekMoonFarewellExit?.();return;}
  };
  window.addEventListener("keydown",this.onKeyDown,true);
  eventBus.emit("shortcut:ready",{id:"joa.basic",keys:"F1 · Mavi Ay kapanışı"});
 },
 async stop(){window.removeEventListener("keydown",this.onKeyDown,true);this.onKeyDown=null;delete window.__ALEK_WORLD_MAP_SHORTCUT_OWNED__;}
});
})();
