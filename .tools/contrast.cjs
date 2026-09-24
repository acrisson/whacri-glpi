const fs=require('fs');
for(const file of ['Dashboard.tsx','Provisionamento.tsx']) {
 const p='D:/WHACRI-GLPI/mini-glpi-FontEnd/src/components/'+file;
 fs.writeFileSync(p,fs.readFileSync(p,'utf8').replaceAll('text-slate-400','text-slate-500'));
}
let p='D:/WHACRI-GLPI/mini-glpi-FontEnd/src/App.tsx';
fs.writeFileSync(p,fs.readFileSync(p,'utf8').replaceAll('text-[10px] text-slate-400 font-bold uppercase','text-[10px] text-slate-500 font-bold uppercase'));
