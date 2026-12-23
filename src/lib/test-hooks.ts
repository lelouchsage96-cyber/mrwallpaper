/** Temporary test copy only. Never merged. */
export const TEST_HOOKS = `!function(){var p=new URLSearchParams(location.search);
if(p.get("t_block"))["localStorage","sessionStorage"].forEach(function(n){Object.defineProperty(window,n,{configurable:true,get:function(){throw new DOMException("blocked","SecurityError")}})});
if(p.get("t_now")){var off=Date.parse(p.get("t_now"))-Date.now(),D=Date;window.Date=class extends D{constructor(){if(arguments.length)super(...arguments);else super(D.now()+off)}static now(){return D.now()+off}}}
if(p.get("t_user"))window.__testUser={id:"test",name:"Test"};
if(p.get("t_slow"))window.__testSlow=Number(p.get("t_slow"));
if(p.get("t_show")){var c=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(!this.download)return c.call(this);var f=this.download,i=new Image();i.src=this.href;i.onload=function(){var b=document.createElement("div");b.setAttribute("role","note");b.style.cssText="position:fixed;z-index:9999;background:#fff;color:#000;font:12px sans-serif;padding:4px;top:0;left:"+(window.__n=(window.__n||0)+1,(window.__n-1)*160)+"px";b.textContent="SAVED "+f+" "+i.naturalWidth+"x"+i.naturalHeight;i.style.cssText="display:block;width:150px";b.appendChild(i);document.body.appendChild(b)}}}
}();`;
