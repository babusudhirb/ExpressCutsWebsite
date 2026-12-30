/**
 * Where a page opens. Inline and first in <body>, so it acts before anything can be painted.
 *
 * A refresh opens the page at the top, and so does a tab that the phone has closed in the
 * background and brings back by itself. Browsers put such a page back where it was, or at the
 * section a link has left in the address ("#services"). Chrome does it late, as a smooth
 * scroll once the page has loaded: on a phone the site seems to open and then run down by
 * itself. Asking for "manual" restoration during a reload is not enough to stop that. So the
 * script makes room and has the layout done at once: the browser restores there and then,
 * unseen, the page is stood at the top, and only then is it told to leave it there.
 *
 * "Back" from another page returns to the place that was left. To the browser a tab brought
 * back looks the same; the difference is that nobody had left it: a page that is left makes
 * a note of it ("page-left"), a page whose browser is closed cannot.
 *
 * A link to a section opens at that section. The HTML holds the phone's layout, and a laptop
 * only finds its own, shorter one when the page's scripts start: until the page has settled,
 * the section is aimed at again whenever the length of the page changes.
 *
 * Whatever is still to come is dropped as soon as the visitor touches the page.
 */
const SCRIPT = `(function(){try{
var note="page-left",left="1",store=null,touched=false;
try{store=sessionStorage;left=store.getItem(note);store.removeItem(note)}catch(e){}
if(store){
addEventListener("pagehide",function(){try{store.setItem(note,"1")}catch(e){}});
addEventListener("pageshow",function(e){if(e.persisted)store.removeItem(note)});
}
["touchstart","wheel","keydown","mousedown"].forEach(function(t){addEventListener(t,function(){touched=true},{once:true,passive:true})});
var nav=performance.getEntriesByType("navigation")[0],type=nav?nav.type:["navigate","reload","back_forward"][performance.navigation.type];
if(type==="reload"||document.wasDiscarded||(type==="back_forward"&&!left)){
var h=document.documentElement,s=h.style;
s.scrollBehavior="auto";s.minHeight="400000px";void h.offsetHeight;
scrollTo(0,0);
s.minHeight="";void h.offsetHeight;h.removeAttribute("style");
history.scrollRestoration="manual";
if(location.hash)history.replaceState(history.state,"",location.pathname+location.search);
var top=function(){if(!touched&&scrollY>0)scrollTo({top:0,behavior:"instant"})};
addEventListener("DOMContentLoaded",top);
addEventListener("load",function(){top();setTimeout(function(){top();history.scrollRestoration="auto"},300)});
}else if(type==="navigate"&&location.hash&&window.ResizeObserver){
var id=decodeURIComponent(location.hash.slice(1)),aim=new ResizeObserver(function(){var to=!touched&&document.getElementById(id);if(to)to.scrollIntoView()});
addEventListener("DOMContentLoaded",function(){aim.observe(document.body)});
addEventListener("load",function(){setTimeout(function(){aim.disconnect()},3000)});
}
}catch(e){}})();`;

export function OpeningPlace() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
