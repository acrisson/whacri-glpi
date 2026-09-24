const fs=require('fs');
let p='D:/WHACRI-GLPI/mini-glpi-FontEnd/src/App.tsx';
let s=fs.readFileSync(p,'utf8').replace("import Logo from '../src/assets/logo.png';", "import Logo from '../src/assets/whacri-logo.png';").replace('Bem vindo a Evehx Engenharia!', 'Bem-vindo ao WHACRI!').replace('className="w-45 h-16"','className="h-12 w-12 rounded-xl bg-white p-1 object-contain"');
fs.writeFileSync(p,s);
p='D:/WHACRI-GLPI/mini-glpi-FontEnd/src/components/Dashboard.tsx';s=fs.readFileSync(p,'utf8').replaceAll('SLA de Chamados','Taxa de resolução').replaceAll('SLA DE CHAMADOS','TAXA DE RESOLUÇÃO');fs.writeFileSync(p,s);
