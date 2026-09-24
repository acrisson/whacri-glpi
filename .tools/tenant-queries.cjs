const fs=require('fs');
for(const name of ['CentroCusto','Equipamento','Chamado','NotaFiscal','Relatorio','WorkflowDefinition']) {
 const p='D:/WHACRI-GLPI/Back-glpi/src/main/java/com/acrisson/miniglpi/repository/'+name+'Repository.java';
 fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace(`extends JpaRepository<${name}, Long>`,`extends TenantRepository<${name}>`));
 const serviceName=name==='WorkflowDefinition'?'Workflow':name;
 const q='D:/WHACRI-GLPI/Back-glpi/src/main/java/com/acrisson/miniglpi/service/'+serviceName+'Service.java';
 fs.writeFileSync(q,fs.readFileSync(q,'utf8').replace(`protected JpaRepository<${name}, Long> repository()`,`protected com.acrisson.miniglpi.repository.TenantRepository<${name}> repository()`));
}
