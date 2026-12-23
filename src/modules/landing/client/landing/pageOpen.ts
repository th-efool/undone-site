/**
 * The page opens when section 1 is truly there: every picture you can see in it is decoded and its fonts are in.
 * This runs as an inline script, straight after section 1 in the page, because waiting for React to start would
 * hold the curtain for seconds longer on a slow phone. `--loaded` tells the ring how far
 * along it is. Ten seconds is the most it ever waits.
 */
export const OPENING = `(function(){
var root=document.documentElement;
if(root.dataset.pageOpen||window.__opening)return;
window.__opening=true;
function open(){if(root.dataset.pageOpen)return;root.dataset.pageOpen='1';window.__opening=false;root.style.setProperty('--loaded',1);window.dispatchEvent(new Event('undone:open'))}
setTimeout(open,10000);
function look(){
var hero=document.getElementById('hero');
if(!hero||!hero.offsetHeight)return setTimeout(look,40);
var wait=[document.fonts.ready],there=0;
hero.querySelectorAll('*').forEach(function(el){
if(el.closest('[data-curtain]'))return;
var r=el.getBoundingClientRect();
if(!r.width||r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth)return;
if(el.tagName==='IMG')return wait.push(el.decode().catch(function(){}));
var url=/url\\("([^"]+)"\\)/.exec(getComputedStyle(el).backgroundImage);
if(url){var picture=new Image();picture.src=url[1];wait.push(picture.decode().catch(function(){}))}
});
wait.forEach(function(one){one.then(function(){root.style.setProperty('--loaded',0.06+0.88*++there/wait.length)})});
Promise.all(wait).then(open);
}
look();
})()`;

/** Runs `then` once the page is open, or at once if it already is. Returns its undo. */
export function whenOpen(then: () => void): () => void {
  if (document.documentElement.dataset.pageOpen) {
    then();
    return () => {};
  }
  window.addEventListener('undone:open', then, { once: true });
  return () => window.removeEventListener('undone:open', then);
}
