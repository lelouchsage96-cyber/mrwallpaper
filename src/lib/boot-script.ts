import { HOLIDAY_BOOT } from "./holiday";
import { ONBOARDING_KEY, PRO_SEEN_KEY, THEME_KEY } from "./storage-keys";

/**
 * Some browsers refuse storage altogether (cookies blocked, some in-app
 * browsers): merely touching localStorage throws, which used to replace every
 * page with the error screen. Give them a stand-in that lasts for the page, so
 * the site works and only forgets. Runs first, before anything reads storage.
 */
export const STORAGE_SCRIPT = `!function(){["localStorage","sessionStorage"].forEach(function(n){try{if(window[n])return}catch(e){}var m=new Map,s={getItem:function(k){k=String(k);return m.has(k)?m.get(k):null},setItem:function(k,v){m.set(String(k),String(v))},removeItem:function(k){m.delete(String(k))},clear:function(){m.clear()},key:function(i){return Array.from(m.keys())[i]||null},get length(){return m.size}};try{Object.defineProperty(window,n,{value:s,configurable:!0})}catch(e){}})}();`;

/**
 * Runs in <head> before first paint: apply stored theme, and skip the splash
 * on returning visits so `/` never flashes the mark then jumps to Home. The
 * holiday look is picked first (see ./holiday).
 */
export const BOOT_SCRIPT = `${HOLIDAY_BOOT}!function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)}),d=t==="light"?!1:t==="system"?matchMedia("(prefers-color-scheme:dark)").matches:!0,e=document.documentElement;e.classList.toggle("dark",d);e.classList.toggle("light",!d);e.style.colorScheme=d?"dark":"light";if(localStorage.getItem(${JSON.stringify(PRO_SEEN_KEY)})==="1"||/[?&]patreon=(ok|moved)\\b/.test(location.search))e.dataset.pro="1";if(location.pathname==="/"&&localStorage.getItem(${JSON.stringify(ONBOARDING_KEY)})==="1")location.replace("/app"+location.search+location.hash)}catch(n){}}();`;
