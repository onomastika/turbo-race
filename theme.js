/* Theme only. No gameplay or character changes. */
(function(){
  var root=document.documentElement, key='turbo-race-theme', saved;
  try { saved=localStorage.getItem(key); } catch(e){}
  function sync(){
    var dark=root.getAttribute('data-theme')==='dark';
    var buttons=document.querySelectorAll('.theme-toggle');
    for(var i=0;i<buttons.length;i++){
      buttons[i].setAttribute('aria-pressed',String(dark));
      buttons[i].setAttribute('aria-label',dark?'Switch to light theme':'Switch to dark theme');
      buttons[i].querySelector('.theme-label').textContent=dark?'Light':'Dark';
    }
    var meta=document.querySelector('meta[name="theme-color"]');
    if(meta)meta.content=dark?'#080f23':'#eef5fc';
  }
  root.setAttribute('data-theme',saved==='dark'?'dark':'light');
  document.addEventListener('DOMContentLoaded',function(){
    sync();
    var buttons=document.querySelectorAll('.theme-toggle');
    for(var i=0;i<buttons.length;i++)buttons[i].addEventListener('click',function(){
      var next=root.getAttribute('data-theme')==='dark'?'light':'dark';
      root.setAttribute('data-theme',next);
      try{localStorage.setItem(key,next);}catch(e){}
      sync();
      window.dispatchEvent(new Event('resize'));
    });
  });
}());
