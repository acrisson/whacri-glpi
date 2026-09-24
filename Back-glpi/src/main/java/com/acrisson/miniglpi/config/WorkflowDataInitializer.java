package com.acrisson.miniglpi.config;

import com.acrisson.miniglpi.model.WorkflowAssigneeType;
import com.acrisson.miniglpi.model.EmpresaOmnichannel;
import com.acrisson.miniglpi.model.WorkflowDefinition;
import com.acrisson.miniglpi.model.WorkflowStep;
import com.acrisson.miniglpi.model.WorkflowStepType;
import com.acrisson.miniglpi.model.WorkflowTransition;
import com.acrisson.miniglpi.repository.WorkflowDefinitionRepository;
import com.acrisson.miniglpi.repository.EmpresaOmnichannelRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
@RequiredArgsConstructor
public class WorkflowDataInitializer implements CommandLineRunner {
    private final WorkflowDefinitionRepository workflowDefinitionRepository;
    private final EmpresaOmnichannelRepository empresaRepository;

    @Override
    public void run(String... args) {
        empresaRepository.findAll().forEach(this::seedWorkflowSolicitacaoComputador);
    }

    public void seedWorkflowSolicitacaoComputador(EmpresaOmnichannel empresa) {
        if (workflowDefinitionRepository.existsByEmpresaIdAndChaveAndVersao(
                empresa.getId(), "SOLICITACAO_COMPUTADOR", 1)) {
            return;
        }

        WorkflowDefinition definition = WorkflowDefinition.builder()
                .empresa(empresa)
                .chave("SOLICITACAO_COMPUTADOR")
                .nome("Solicitacao de computador")
                .descricao("Fluxo padrao para solicitar, aprovar, comprar, preparar e entregar um computador.")
                .versao(1)
                .ativo(true)
                .build();

        WorkflowStep inicio = workflowStep("INICIO", "Solicitacao aberta", WorkflowStepType.INICIO,
                WorkflowAssigneeType.SEM_RESPONSAVEL, null, null, 0);
        WorkflowStep aprovacaoGestor = workflowStep("APROVACAO_GESTOR", "Aprovacao do gestor", WorkflowStepType.APROVACAO,
                WorkflowAssigneeType.CAMPO_FORMULARIO, "gestorId", 24, 10);
        WorkflowStep analiseTi = workflowStep("ANALISE_TI", "Analise de disponibilidade pela TI", WorkflowStepType.TAREFA,
                WorkflowAssigneeType.ROLE, "TECNICO", 24, 20);
        WorkflowStep compras = workflowStep("COMPRAS", "Compra do equipamento", WorkflowStepType.TAREFA,
                WorkflowAssigneeType.ROLE, "FINANCEIRO", 72, 30);
        WorkflowStep preparacaoTi = workflowStep("PREPARACAO_TI", "Preparacao do equipamento", WorkflowStepType.TAREFA,
                WorkflowAssigneeType.ROLE, "TECNICO", 24, 40);
        WorkflowStep confirmacaoUsuario = workflowStep("CONFIRMACAO_USUARIO", "Confirmacao do usuario", WorkflowStepType.TAREFA,
                WorkflowAssigneeType.SOLICITANTE, null, 24, 50);
        WorkflowStep finalizado = workflowStep("FINALIZADO", "Processo finalizado", WorkflowStepType.FIM,
                WorkflowAssigneeType.SEM_RESPONSAVEL, null, null, 90);
        WorkflowStep rejeitado = workflowStep("REJEITADO", "Solicitacao rejeitada", WorkflowStepType.FIM,
                WorkflowAssigneeType.SEM_RESPONSAVEL, null, null, 91);

        definition.getSteps().addAll(List.of(
                inicio,
                aprovacaoGestor,
                analiseTi,
                compras,
                preparacaoTi,
                confirmacaoUsuario,
                finalizado,
                rejeitado
        ));
        definition.getSteps().forEach(step -> step.setDefinition(definition));

        definition.getTransitions().addAll(List.of(
                workflowTransition(definition, inicio, aprovacaoGestor, "INICIAR", "Enviar para aprovacao", null, 0),
                workflowTransition(definition, aprovacaoGestor, analiseTi, "APROVAR", "Aprovar solicitacao", null, 10),
                workflowTransition(definition, aprovacaoGestor, rejeitado, "REJEITAR", "Rejeitar solicitacao", null, 20),
                workflowTransition(definition, analiseTi, compras, "COMPRAR", "Encaminhar para compras", "form.precisaCompra == true", 30),
                workflowTransition(definition, analiseTi, preparacaoTi, "RESERVAR", "Reservar equipamento em estoque", "form.precisaCompra != true", 40),
                workflowTransition(definition, compras, preparacaoTi, "RECEBER", "Compra recebida", null, 50),
                workflowTransition(definition, preparacaoTi, confirmacaoUsuario, "ENTREGAR", "Entregar equipamento", null, 60),
                workflowTransition(definition, confirmacaoUsuario, finalizado, "CONFIRMAR", "Confirmar recebimento", null, 70)
        ));

        workflowDefinitionRepository.save(definition);
    }

    private WorkflowStep workflowStep(
            String chave,
            String nome,
            WorkflowStepType tipo,
            WorkflowAssigneeType responsavelTipo,
            String responsavelValor,
            Integer prazoHoras,
            int ordem
    ) {
        return WorkflowStep.builder()
                .chave(chave)
                .nome(nome)
                .tipo(tipo)
                .responsavelTipo(responsavelTipo)
                .responsavelValor(responsavelValor)
                .prazoHoras(prazoHoras)
                .ordem(ordem)
                .build();
    }

    private WorkflowTransition workflowTransition(
            WorkflowDefinition definition,
            WorkflowStep fromStep,
            WorkflowStep toStep,
            String acao,
            String nome,
            String condicao,
            int ordem
    ) {
        return WorkflowTransition.builder()
                .definition(definition)
                .fromStep(fromStep)
                .toStep(toStep)
                .acao(acao)
                .nome(nome)
                .condicao(condicao)
                .ordem(ordem)
                .build();
    }
}
