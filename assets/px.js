/* Meta Pixel: PageView on load, Lead when a lead form is accepted by the API. */
(function(){
  var ID='1630069875528889';
  !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
  fbq('init',ID);fbq('track','PageView');
  var of=window.fetch;
  if(of)window.fetch=function(u,o){var p=of.apply(this,arguments);try{if(String(u).indexOf('build-lead')>-1)p.then(function(r){if(r&&r.ok)fbq('track','Lead')})}catch(e){}return p};
})();
