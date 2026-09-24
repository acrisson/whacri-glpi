const fs=require('fs');
const p='D:/WHACRI-GLPI/mini-glpi-FontEnd/src/components/Usuarios.tsx';
fs.writeFileSync(p,fs.readFileSync(p,'utf8').replaceAll('length < 6','length < 8').replaceAll('minLength={6}','minLength={8}').replaceAll('6 caracteres','8 caracteres'));
