/**
 * Runs before the page paints: sets the saved language and direction on <html>, so Arabic does not
 * flash left-to-right first. It repeats the logic of the provider in plain JavaScript, because it
 * runs before React exists.
 */
export const LOCALE_BOOT_SCRIPT = [
  // The host adds a comment with line breaks to <head>. Those stray text nodes make React give up on the
  // server-made page and draw it all again, so they are removed before it starts.
  'try{Array.prototype.slice.call(document.head.childNodes).forEach(function(n){',
  'if(n.nodeType===3&&!n.textContent.trim())n.remove()})}catch(e){}',
  '(function(){try{',
  "var l=localStorage.getItem('aich.locale');",
  "if(l!=='fr'&&l!=='ar'&&l!=='en'){",
  "var p=navigator.languages||[navigator.language||'en'];l='en';",
  "for(var i=0;i<p.length;i++){var b=String(p[i]).toLowerCase().split('-')[0];",
  "if(b==='fr'||b==='ar'||b==='en'){l=b;break}}}",
  "document.documentElement.lang=l;document.documentElement.dir=l==='ar'?'rtl':'ltr'",
  '}catch(e){}})();',
].join('');
