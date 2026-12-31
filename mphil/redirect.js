
const slug=location.hash.slice(1);
const directory=location.protocol==='file:'?'../index.html':'../';
location.replace(directory+'#mphil'+(/^[a-z0-9-]+$/.test(slug)?'?alum='+encodeURIComponent(slug):''));
