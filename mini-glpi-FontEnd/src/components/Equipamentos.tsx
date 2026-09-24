import {UserFacingError} from '../utils/apiErrors';
import {userMessage} from '../utils/apiErrors';
import React, { useState } from 'react';
import { FaComputer } from "react-icons/fa6";
import { 
  Plus, 
  Search, 
  Filter, 
  HardDrive, 
  Laptop, 
  Tv, 
  Printer, 
  Server, 
  Layers, 
  Zap,
  CheckCircle,
  Clock,
  Settings,
  X,
  AlertTriangle,
  Edit,
  User,
  Link2,
  Cpu,
  MapPin,
  Hash
} from 'lucide-react';
import { Equipamento, CentroCusto, EquipamentoStatus } from '../types';
import { getTodayInputDate, normalizeDateInputValue } from '../utils/date';

interface EquipamentosProps {
  equipamentos: Equipamento[];
  centrosCusto: CentroCusto[];
  loading: boolean;
  onAddEquipamento: (novo: Omit<Equipamento, 'id'>) => Promise<void>;
  onUpdateEquipamento?: (id: number, dados: Omit<Equipamento, 'id'>) => Promise<void>;
}

export default function Equipamentos({ 
  equipamentos, 
  centrosCusto, 
  loading, 
  onAddEquipamento,
  onUpdateEquipamento
}: EquipamentosProps) {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('TODOS');
  const [filterTipo, setFilterTipo] = useState<string>('TODOS');
  
  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [selectedEquipamento, setSelectedEquipamento] = useState<Equipamento | null>(null);

  // Form states
  const [nome, setNome] = useState('');
  const [patrimonio, setPatrimonio] = useState('');
  const [tipo, setTipo] = useState('Laptop');
  const [serialNumber, setSerialNumber] = useState('');
  const [marca, setMarca] = useState('');
  const [modelo, setModelo] = useState('');
  const [monitor, setMonitor] = useState('');
  const [equipamentosVinculados, setEquipamentosVinculados] = useState('');
  const [processador, setProcessador] = useState('');
  const [memoria, setMemoria] = useState('');
  const [armazenamento, setArmazenamento] = useState('');
  const [placaDeVideo, setPlacaDeVideo] = useState('');
  const [localizacao, setLocalizacao] = useState('');
  const [usuarioResponsavel, setUsuarioResponsavel] = useState('');
  const [valorAquisicao, setValorAquisicao] = useState<number>(0);
  const [dataAquisicao, setDataAquisicao] = useState(getTodayInputDate());
  const [centroCustoId, setCentroCustoId] = useState(centrosCusto[0]?.id.toString() || '1');
  const [status, setStatus] = useState<EquipamentoStatus>('ESTOQUE');

  const getTipoIcon = (tipo: string) => {
    const normalizedTipo = tipo.toLowerCase();

    if ( normalizedTipo.includes('notebook')) {
      return <Laptop className="text-blue-600" size={18} />;
    }

    if (normalizedTipo.includes('monitor')) {
      return <Tv className="text-cyan-600" size={18} />;
    }

    if (normalizedTipo.includes('impressora')) {
      return <Printer className="text-amber-600" size={18} />;
    }

    if (normalizedTipo.includes('servidor') || normalizedTipo.includes('server')) {
      return <Server className="text-indigo-600" size={18} />;
    }

    if (normalizedTipo.includes('nobreak')) {
      return <Zap className="text-yellow-600" size={18} />;
    }

    if (normalizedTipo.includes('infra')) {
      return <Layers className="text-rose-600" size={18} />;
    }

    return <FaComputer className="text-green-600" size={20} />;
  };

  const getStatusBadge = (status: EquipamentoStatus) => {
    const map = {
      ESTOQUE: { bg: 'bg-emerald-50 text-emerald-700 border-emerald-100', text: 'Em Estoque' },
      ATIVO: { bg: 'bg-sky-50 text-sky-700 border-sky-100', text: 'Ativo' },
      MANUTENCAO: { bg: 'bg-amber-50 text-amber-700 border-amber-100', text: 'Em Manutenção' },
      BAIXADO: { bg: 'bg-rose-50 text-rose-700 border-rose-100', text: 'Baixado' }
    };
    const style = map[status] || map.ESTOQUE;
    return (
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${style.bg}`}>
        {style.text}
      </span>
    );
  };

  const formatCurrency = (value: number) => {
    const normalizedValue = Number(value);
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(Number.isFinite(normalizedValue) ? normalizedValue : 0);
  };

  const getCentroCustoNome = (eq: Equipamento) => {
    const centroCusto = centrosCusto.find(cc => cc.id === eq.centroCustoId);
    return eq.centroCustoNome || centroCusto?.nome || (eq.centroCustoId ? `#${eq.centroCustoId}` : 'Nao informado');
  };

  const hasValue = (value?: string | number | null) => {
    const normalized = String(value ?? '').trim();
    return normalized && normalized !== '0' && normalized.toLowerCase() !== 'null' && normalized.toLowerCase() !== 'undefined';
  };

  const showValue = (value?: string | number | null) => hasValue(value) ? String(value).trim() : 'Nao informado';

  const normalizeKey = (value?: string | number | null) => (
    String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()
  );

  const isMachineTypeText = (value?: string | number | null) => {
    const text = normalizeKey(value);
    return text.includes('notebook')
      || text.includes('desktop')
      || text.includes('computador')
      || text.includes('microcomputador')
      || text.includes('not');
  };

  const getEquipamentoText = (eq: Equipamento) => normalizeKey([
    eq.nome,
    eq.patrimonio,
    eq.serialNumber,
    eq.marca,
    eq.modelo,
    eq.monitor,
    eq.equipamentosVinculados,
    eq.usuarioResponsavel,
    eq.localizacao
  ].filter(Boolean).join(' '));

  const isMonitorLike = (eq: Equipamento) => {
    const text = normalizeKey(`${eq.tipo} ${eq.nome} ${eq.modelo}`);
    return text.includes('monitor');
  };

  const isMachineLike = (eq: Equipamento) => {
    const text = normalizeKey(`${eq.tipo} ${eq.nome}`);
    return isMachineTypeText(text);
  };

  const isSameFilledValue = (left?: string, right?: string) => {
    const normalizedLeft = normalizeKey(left);
    const normalizedRight = normalizeKey(right);
    return Boolean(normalizedLeft && normalizedRight && normalizedLeft === normalizedRight);
  };

  const referencesEquipment = (sourceText: string, target: Equipamento) => {
    const targetKeys = [
      target.patrimonio,
      target.serialNumber,
      target.nome,
      target.modelo
    ]
      .map(normalizeKey)
      .filter(key => key.length >= 3);

    return targetKeys.some(key => sourceText.includes(key));
  };

  const getEquipamentosVinculados = (eq: Equipamento) => {
    const selectedText = getEquipamentoText(eq);
    const monitorText = normalizeKey(eq.monitor);
    const vinculosText = normalizeKey(eq.equipamentosVinculados);

    return equipamentos
      .filter(item => item.id !== eq.id)
      .map(item => {
        const itemText = getEquipamentoText(item);
        const motivos = new Set<string>();

        if (monitorText && referencesEquipment(monitorText, item)) {
          motivos.add('Monitor informado no cadastro');
        }

        if (vinculosText && referencesEquipment(vinculosText, item)) {
          motivos.add('Informado em vinculados');
        }

        const itemModelKey = normalizeKey(item.modelo);
        if (isMonitorLike(item) && monitorText && (itemText.includes(monitorText) || (itemModelKey.length >= 3 && monitorText.includes(itemModelKey)))) {
          motivos.add('Monitor informado no cadastro');
        }

        if (isMonitorLike(eq) && referencesEquipment(selectedText, item)) {
          motivos.add('Maquina vinculada a este monitor');
        }

        if (normalizeKey(item.monitor) && referencesEquipment(normalizeKey(item.monitor), eq)) {
          motivos.add('Referencia este equipamento');
        }

        if (normalizeKey(item.equipamentosVinculados) && referencesEquipment(normalizeKey(item.equipamentosVinculados), eq)) {
          motivos.add('Referencia este equipamento');
        }

        if (isSameFilledValue(eq.usuarioResponsavel, item.usuarioResponsavel) && (isMonitorLike(item) || isMachineLike(eq) || isMonitorLike(eq))) {
          motivos.add('Mesmo responsavel');
        }

        if (isSameFilledValue(eq.localizacao, item.localizacao) && (isMonitorLike(item) || isMonitorLike(eq))) {
          motivos.add('Mesmo setor/localizacao');
        }

        return { equipamento: item, motivos: Array.from(motivos) };
      })
      .filter(item => item.motivos.length > 0)
      .sort((a, b) => Number(isMonitorLike(b.equipamento)) - Number(isMonitorLike(a.equipamento)));
  };

  const filtered = equipamentos.filter(eq => {
    const normalizedSearch = search.toLowerCase();
    const matchesSearch = [
      eq.nome,
      eq.patrimonio,
      eq.serialNumber,
      eq.usuarioResponsavel,
      eq.marca,
      eq.modelo,
      eq.monitor,
      eq.equipamentosVinculados,
      eq.processador,
      eq.memoria,
      eq.armazenamento,
      eq.placaDeVideo
    ]
      .filter(Boolean)
      .some(value => String(value).toLowerCase().includes(normalizedSearch));

    const matchesStatus = filterStatus === 'TODOS' || eq.status === filterStatus;
    const matchesTipo = filterTipo === 'TODOS' || eq.tipo === filterTipo;

    return matchesSearch && matchesStatus && matchesTipo;
  });
  // lista de tipos únicos para filtro, garantindo que tipos já presentes nos equipamentos sejam sempre opções, mesmo que não estejam na lista pré-definida
  const tiposDisponiveis = Array.from(new Set([
    'Note-Externo',
    'Notebook',
    'Desktop',
    'Monitor',
    'Impressora',
    'Servidor',
    'Nobreak',
    'Infra',
    'Outro',
    ...equipamentos.map(eq => eq.tipo).filter(Boolean)
  ]));

  const handleOpenModal = () => {
    setErrorMsg(null);
    setEditingId(null);
    setNome('');
    setPatrimonio('');
    setSerialNumber('');
    setMarca('');
    setModelo('');
    setMonitor('');
    setEquipamentosVinculados('');
    setProcessador('');
    setMemoria('');
    setArmazenamento('');
    setPlacaDeVideo('');
    setLocalizacao('');
    setUsuarioResponsavel('');
    setValorAquisicao(0);
    setDataAquisicao(getTodayInputDate());
    if (centrosCusto.length > 0) {
      setCentroCustoId(centrosCusto[0].id.toString());
    }
    setStatus('ESTOQUE');
    setShowModal(true);
  };

  const handleEditModal = (eq: Equipamento) => {
    setErrorMsg(null);
    setEditingId(eq.id);
    setNome(eq.nome);
    setPatrimonio(eq.patrimonio);
    setTipo(eq.tipo || 'Outro');
    setSerialNumber(eq.serialNumber);
    setMarca(eq.marca);
    setModelo(eq.modelo);
    setMonitor(eq.monitor ?? '');
    setEquipamentosVinculados(eq.equipamentosVinculados ?? '');
    setProcessador(eq.processador ?? '');
    setMemoria(eq.memoria ?? '');
    setArmazenamento(eq.armazenamento ?? '');
    setPlacaDeVideo(eq.placaDeVideo ?? '');
    setLocalizacao(eq.localizacao ?? '');
    setUsuarioResponsavel(eq.usuarioResponsavel ?? '');
    setValorAquisicao(eq.valorAquisicao);
    setDataAquisicao(normalizeDateInputValue(eq.dataAquisicao));
    setCentroCustoId((eq.centroCustoId || centrosCusto[0]?.id || '').toString());
    setStatus(eq.status);
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingId(null);
  };

  const clearMachineFields = () => {
    setMonitor('');
    setEquipamentosVinculados('');
    setProcessador('');
    setMemoria('');
    setArmazenamento('');
    setPlacaDeVideo('');
  };

  const handleTipoChange = (novoTipo: string) => {
    setTipo(novoTipo);
    if (!isMachineTypeText(novoTipo)) {
      clearMachineFields();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    
    if (!nome.trim() || !patrimonio.trim() || !centroCustoId) {
      setErrorMsg('Por favor, preencha os campos obrigatórios (Nome, Patrimônio e Centro de Custo).');
      return;
    }

    if (valorAquisicao < 0) {
      setErrorMsg('O valor de aquisição não pode ser negativo.');
      return;
    }

    setSubmitting(true);
    try {
      const salvarDetalhesMaquina = isMachineTypeText(tipo);
      const dados = {
        nome: nome.trim(),
        patrimonio: patrimonio.trim(),
        tipo,
        serialNumber: serialNumber.trim(),
        marca: marca.trim(),
        modelo: modelo.trim(),
        monitor: salvarDetalhesMaquina ? monitor.trim() : '',
        equipamentosVinculados: salvarDetalhesMaquina ? equipamentosVinculados.trim() : '',
        processador: salvarDetalhesMaquina ? processador.trim() : '',
        memoria: salvarDetalhesMaquina ? memoria.trim() : '',
        armazenamento: salvarDetalhesMaquina ? armazenamento.trim() : '',
        placaDeVideo: salvarDetalhesMaquina ? placaDeVideo.trim() : '',
        localizacao: localizacao.trim(),
        usuarioResponsavel: usuarioResponsavel.trim(),
        valorAquisicao,
        dataAquisicao: normalizeDateInputValue(dataAquisicao),
        centroCustoId: Number(centroCustoId),
        status
      };

      if (editingId) {
        // Update mode
        if (onUpdateEquipamento) {
          await onUpdateEquipamento(editingId, dados);
        } else {
          throw new UserFacingError('Função de atualização não disponível');
        }
      } else {
        // Create mode
        await onAddEquipamento(dados);
      }

      handleCloseModal();
    } catch (err: any) {
      setErrorMsg(userMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const equipamentoDetalhe = selectedEquipamento
    ? equipamentos.find(eq => eq.id === selectedEquipamento.id) ?? selectedEquipamento
    : null;
  const equipamentosVinculadosEncontrados = equipamentoDetalhe ? getEquipamentosVinculados(equipamentoDetalhe) : [];
  const monitorInformadoSemAtivo = Boolean(
    equipamentoDetalhe?.monitor
    && hasValue(equipamentoDetalhe.monitor)
    && !equipamentosVinculadosEncontrados.some(item => item.motivos.includes('Monitor informado no cadastro'))
  );
  const vinculadosInformadosSemAtivo = Boolean(
    equipamentoDetalhe?.equipamentosVinculados
    && hasValue(equipamentoDetalhe.equipamentosVinculados)
    && !equipamentosVinculadosEncontrados.some(item => item.motivos.includes('Informado em vinculados'))
  );
  const totalVinculos = equipamentosVinculadosEncontrados.length
    + (monitorInformadoSemAtivo ? 1 : 0)
    + (vinculadosInformadosSemAtivo ? 1 : 0);
  const showMachineFields = isMachineTypeText(tipo);
  const detalheEhMaquina = equipamentoDetalhe ? isMachineLike(equipamentoDetalhe) : false;

  return (
    <div id="equipamentos-module" className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Equipamentos</h2>
          <p className="text-sm text-slate-500">Cadastro de ativos de hardware.</p>
        </div>
        <button
          id="btn-novo-equipamento"
          onClick={handleOpenModal}
          className="inline-flex items-center gap-2 px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm rounded-xl border border-transparent shadow shadow-sky-600/20 hover:shadow-md cursor-pointer transition-all hover:-translate-y-0.5"
        >
          <Plus size={18} />
          Cadastrar Equipamento
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm flex flex-col md:flex-row gap-4">
        <div className="relative flex-1">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
            <Search size={18} />
          </span>
          <input name="search"
            type="text"
            placeholder="Buscar por nome, patrimonio, responsavel ou serial..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="block w-full pl-10 pr-3 py-2 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm transition-all bg-slate-50/50"
          />
        </div>

        <div className="flex flex-wrap gap-2.5">
          <div className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-slate-50/50 rounded-xl text-xs font-semibold text-slate-500 uppercase tracking-widest">
            <Filter size={14} />
            Tipo:
          </div>
          <select name="filterTipo"
            value={filterTipo}
            onChange={(e) => setFilterTipo(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
          >
            <option value="TODOS">Todos os Tipos</option>
            {tiposDisponiveis.map(tipoItem => (
              <option key={tipoItem} value={tipoItem}>{tipoItem}</option>
            ))}
          </select>

          <div className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-slate-50/50 rounded-xl text-xs font-semibold text-slate-500 uppercase tracking-widest">
            Status:
          </div>
          <select name="filterStatus"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
          >
            <option value="TODOS">Todos os Status</option>
            <option value="ESTOQUE">Em Estoque</option>
            <option value="ATIVO">Ativo</option>
            <option value="MANUTENCAO">Em Manutenção</option>
            <option value="BAIXADO">Baixado</option>
          </select>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 flex flex-col items-center gap-3">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-sky-600"></div>
            <span className="text-xs text-slate-500">Buscando equipamentos...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-16 text-center text-slate-500">
            <HardDrive size={40} className="mx-auto text-slate-300 mb-3" />
            <p className="font-semibold text-slate-700">Nenhum equipamento cadastrado</p>
            <p className="text-xs mt-1">Experimente alterar os filtros de status ou fazer uma nova pesquisa.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="px-6 py-4">Equipamento</th>
                  <th className="px-6 py-4">Patrimônio</th>
                  <th className="px-6 py-4">Responsável</th>
                  <th className="px-6 py-4">Serial</th>
                  <th className="px-6 py-4">Centro de Custo</th>
                  <th className="px-6 py-4">Valor Aquisição</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filtered.map((eq) => (
                  <tr key={eq.id} className="hover:bg-slate-50/40 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                          {getTipoIcon(eq.tipo)}
                        </div>
                        <div>
                          <button
                            type="button"
                            id={`eq-name-${eq.id}`}
                            onClick={() => setSelectedEquipamento(eq)}
                            className="font-semibold text-slate-900 hover:text-sky-700 cursor-pointer text-left"
                          >
                            {eq.nome}
                          </button>
                          <p className="text-[10px] text-slate-500">Adquirido em: {eq.dataAquisicao}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs font-semibold text-slate-700">
                      <button
                        type="button"
                        onClick={() => setSelectedEquipamento(eq)}
                        className="hover:text-sky-700 hover:underline decoration-sky-300 underline-offset-2 cursor-pointer"
                      >
                        {eq.patrimonio || 'Nao informado'}
                      </button>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-xs font-semibold text-slate-800">{eq.usuarioResponsavel || 'Nenhum'}</span>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs font-semibold text-slate-600">
                      {eq.serialNumber || 'Nao informado'}
                    </td>
                    <td className="px-6 py-4">
                      <div>
                        <span className="text-xs font-semibold text-slate-800">{getCentroCustoNome(eq)}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs font-bold text-slate-900">
                      {formatCurrency(eq.valorAquisicao)}
                    </td>
                    <td className="px-6 py-4">
                      {getStatusBadge(eq.status)}
                    </td>
                    <td className="px-6 py-4">
                      <button
                        onClick={() => handleEditModal(eq)}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 transition-colors text-xs font-medium border border-sky-200"
                      >
                        <Edit size={14} />
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Creation Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-100 max-w-lg w-full max-h-[90vh] flex flex-col animate-fade-in">
            
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-950 flex items-center gap-2">
                <HardDrive size={18} className="text-sky-600" />
                {editingId ? 'Editar Equipamento' : 'Cadastrar Novo Equipamento'}
              </h3>
              <button 
                onClick={handleCloseModal}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Error messaging */}
            {errorMsg && (
              <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex gap-2">
                <AlertTriangle className="shrink-0 text-rose-600" size={16} />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nome do Equipamento *
                  </label>
                  <input name="nome"
                    type="text"
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Ex: Notebook Dell Latitude 3420"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Número de Patrimônio *
                  </label>
                  <input name="patrimonio"
                    type="text"
                    required
                    value={patrimonio}
                    onChange={(e) => setPatrimonio(e.target.value)}
                    placeholder="Ex: EVE-COMP-NOT01"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tipo de Equipamento
                  </label>
                  <select name="tipo"
                    value={tipo}
                    onChange={(e) => handleTipoChange(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="Note-Externo">Note-Externo</option>
                    <option value="Notebook">Notebook</option>
                    <option value="Desktop">Desktop</option>
                    <option value="Monitor">Monitor</option>
                    <option value="Impressora">Impressora</option>
                    <option value="Servidor">Servidor</option>
                    <option value="Nobreak">Nobreak</option>
                    <option value="Infra">Infra</option>
                    <option value="Outro">Outro</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Número de Série
                  </label>
                  <input name="serialNumber"
                    type="text"
                    value={serialNumber}
                    onChange={(e) => setSerialNumber(e.target.value)}
                    placeholder="Serial do hardware"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Marca
                  </label>
                  <input name="marca"
                    type="text"
                    value={marca}
                    onChange={(e) => setMarca(e.target.value)}
                    placeholder="Ex: Dell"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Modelo
                  </label>
                  <input name="modelo"
                    type="text"
                    value={modelo}
                    onChange={(e) => setModelo(e.target.value)}
                    placeholder="Ex: Latitude 3420"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                {showMachineFields && (
                  <>
                    <div className="col-span-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
                        <Link2 size={14} className="text-sky-600" />
                        Detalhes e equipamentos vinculados
                      </div>
                    </div>

                    <div className="col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Monitor vinculado
                      </label>
                      <textarea name="monitor"
                        rows={2}
                        value={monitor}
                        onChange={(e) => setMonitor(e.target.value)}
                        placeholder="Ex: Monitor Dell SE2225HM - patrimonio 1136 - serial 5NNHCB4"
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 resize-y"
                      />
                    </div>

                    <div className="col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Outros equipamentos vinculados
                      </label>
                      <textarea name="equipamentosVinculados"
                        rows={3}
                        value={equipamentosVinculados}
                        onChange={(e) => setEquipamentosVinculados(e.target.value)}
                        placeholder="Ex: Dock station, webcam, teclado, mouse, adaptador USB/LAN com patrimonio e serial"
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 resize-y"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Processador
                      </label>
                      <input name="processador"
                        type="text"
                        value={processador}
                        onChange={(e) => setProcessador(e.target.value)}
                        placeholder="Ex: i5-1235U"
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Memoria RAM
                      </label>
                      <input name="memoria"
                        type="text"
                        value={memoria}
                        onChange={(e) => setMemoria(e.target.value)}
                        placeholder="Ex: 16GB"
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Armazenamento
                      </label>
                      <input name="armazenamento"
                        type="text"
                        value={armazenamento}
                        onChange={(e) => setArmazenamento(e.target.value)}
                        placeholder="Ex: NVMe 512GB"
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Placa de video
                      </label>
                      <input name="placaDeVideo"
                        type="text"
                        value={placaDeVideo}
                        onChange={(e) => setPlacaDeVideo(e.target.value)}
                        placeholder="Ex: Intel Iris Xe"
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Localização
                  </label>
                  <input name="localizacao"
                    type="text"
                    value={localizacao}
                    onChange={(e) => setLocalizacao(e.target.value)}
                    placeholder="Ex: Sala 101, Escritório TI"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Responsável
                  </label>
                  <input name="usuarioResponsavel"
                    type="text"
                    value={usuarioResponsavel}
                    onChange={(e) => setUsuarioResponsavel(e.target.value)}
                    placeholder="Nome do responsável pelo equipamento"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Valor de Aquisição (R$)
                  </label>
                  <input name="valorAquisicao"
                    type="number"
                    step="0.01"
                    value={valorAquisicao}
                    onChange={(e) => setValorAquisicao(Number(e.target.value))}
                    placeholder="Ex: 4500.00"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Data de Aquisição
                  </label>
                  <input name="dataAquisicao"
                    type="date"
                    value={dataAquisicao}
                    onChange={(e) => setDataAquisicao(normalizeDateInputValue(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Centro de Custo Responsável
                  </label>
                  <select name="centroCustoId"
                    value={centroCustoId}
                    onChange={(e) => setCentroCustoId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    {centrosCusto.map(cc => (
                      <option key={cc.id} value={cc.id}>
                        {cc.nome} ({cc.codigo})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status Inicial
                  </label>
                  <select name="status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as EquipamentoStatus)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="ESTOQUE">Em Estoque</option>
                    <option value="ATIVO">Ativo</option>
                    <option value="MANUTENCAO">Manutenção</option>
                    <option value="BAIXADO">Baixado</option>
                  </select>
                </div>

              </div>

              {/* Submits buttons */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3.5">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-xl transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  id="btn-confirm-create-eq"
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl shadow cursor-pointer disabled:opacity-50 transition-all"
                >
                  {submitting ? (editingId ? 'Salvando...' : 'Cadastrando...') : (editingId ? 'Salvar Alterações' : 'Cadastrar Equipamento')}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {equipamentoDetalhe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-100 w-full max-w-6xl max-h-[92vh] flex flex-col animate-fade-in">
            <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-100">
              <div className="min-w-0 flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 shrink-0">
                  {getTipoIcon(equipamentoDetalhe.tipo)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-950 truncate">
                      {showValue(equipamentoDetalhe.nome)}
                    </h3>
                    {getStatusBadge(equipamentoDetalhe.status)}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Patrimonio {showValue(equipamentoDetalhe.patrimonio)} | Serial {showValue(equipamentoDetalhe.serialNumber)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    handleEditModal(equipamentoDetalhe);
                    setSelectedEquipamento(null);
                  }}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 transition-colors text-xs font-bold border border-sky-200 cursor-pointer"
                >
                  <Edit size={14} />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedEquipamento(null)}
                  className="p-2 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Fechar detalhes"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto p-6 space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 rounded-xl border border-slate-100 bg-slate-50/40 p-4">
                  <div className="flex items-center gap-2 mb-4">
                    <Settings size={16} className="text-sky-600" />
                    <h4 className="text-sm font-bold text-slate-900">
                      {detalheEhMaquina ? 'Especificacoes da maquina' : 'Dados do ativo'}
                    </h4>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(detalheEhMaquina ? [
                      ['Marca', equipamentoDetalhe.marca],
                      ['Modelo', equipamentoDetalhe.modelo],
                      ['Processador', equipamentoDetalhe.processador],
                      ['Memoria RAM', equipamentoDetalhe.memoria],
                      ['Armazenamento', equipamentoDetalhe.armazenamento],
                      ['Placa de video', equipamentoDetalhe.placaDeVideo]
                    ] : [
                      ['Marca', equipamentoDetalhe.marca],
                      ['Modelo', equipamentoDetalhe.modelo],
                      ['Numero de serie', equipamentoDetalhe.serialNumber],
                      ['Tipo', equipamentoDetalhe.tipo]
                    ]).map(([label, value]) => (
                      <div key={label} className="rounded-lg border border-slate-100 bg-white px-3 py-2">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{label}</p>
                        <p className="text-sm font-semibold text-slate-800 mt-1 break-words">{showValue(value)}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-100 bg-white p-4">
                  <div className="flex items-center gap-2 mb-4">
                    <User size={16} className="text-sky-600" />
                    <h4 className="text-sm font-bold text-slate-900">Responsavel e localizacao</h4>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Usuario responsavel</p>
                      <p className="text-sm font-semibold text-slate-900 mt-1">{showValue(equipamentoDetalhe.usuarioResponsavel)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Setor / localizacao</p>
                      <p className="text-sm font-semibold text-slate-900 mt-1">{showValue(equipamentoDetalhe.localizacao)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Centro de custo</p>
                      <p className="text-sm font-semibold text-slate-900 mt-1">{getCentroCustoNome(equipamentoDetalhe)}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-100 bg-white px-4 py-3">
                  <div className="flex items-center gap-2 text-slate-400">
                    <Hash size={14} />
                    <span className="text-[10px] font-bold uppercase tracking-wider">Patrimonio</span>
                  </div>
                  <p className="mt-2 font-mono text-sm font-bold text-slate-900">{showValue(equipamentoDetalhe.patrimonio)}</p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-white px-4 py-3">
                  <div className="flex items-center gap-2 text-slate-400">
                    <Cpu size={14} />
                    <span className="text-[10px] font-bold uppercase tracking-wider">Tipo</span>
                  </div>
                  <p className="mt-2 text-sm font-bold text-slate-900">{showValue(equipamentoDetalhe.tipo)}</p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-white px-4 py-3">
                  <div className="flex items-center gap-2 text-slate-400">
                    <Clock size={14} />
                    <span className="text-[10px] font-bold uppercase tracking-wider">Aquisicao</span>
                  </div>
                  <p className="mt-2 text-sm font-bold text-slate-900">{showValue(equipamentoDetalhe.dataAquisicao)}</p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-white px-4 py-3">
                  <div className="flex items-center gap-2 text-slate-400">
                    <MapPin size={14} />
                    <span className="text-[10px] font-bold uppercase tracking-wider">Valor</span>
                  </div>
                  <p className="mt-2 text-sm font-bold text-slate-900">{formatCurrency(equipamentoDetalhe.valorAquisicao)}</p>
                </div>
              </div>

              {(detalheEhMaquina || totalVinculos > 0 || hasValue(equipamentoDetalhe.monitor) || hasValue(equipamentoDetalhe.equipamentosVinculados)) && (
                <div className="rounded-xl border border-slate-100 bg-white p-4">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-2">
                      <Link2 size={16} className="text-sky-600" />
                      <h4 className="text-sm font-bold text-slate-900">Equipamentos vinculados</h4>
                    </div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      {totalVinculos} item(ns)
                    </span>
                  </div>

                  <div className="space-y-3">
                    {hasValue(equipamentoDetalhe.monitor) && (
                      <div className="rounded-lg border border-cyan-100 bg-cyan-50/50 px-3 py-3">
                        <div className="flex items-start gap-3">
                          <div className="p-2 rounded-lg bg-white border border-cyan-100">
                            <Tv size={16} className="text-cyan-700" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-cyan-900">Monitor informado no cadastro</p>
                            <p className="text-sm font-semibold text-slate-900 mt-1 break-words">{showValue(equipamentoDetalhe.monitor)}</p>
                            {monitorInformadoSemAtivo && (
                              <p className="text-[11px] text-cyan-800 mt-1">
                                
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {hasValue(equipamentoDetalhe.equipamentosVinculados) && (
                      <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 px-3 py-3">
                        <div className="flex items-start gap-3">
                          <div className="p-2 rounded-lg bg-white border border-indigo-100">
                            <Layers size={16} className="text-indigo-700" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-indigo-900">Outros equipamentos vinculados</p>
                            <p className="text-sm font-semibold text-slate-900 mt-1 whitespace-pre-wrap break-words">
                              {showValue(equipamentoDetalhe.equipamentosVinculados)}
                            </p>
                            
                          </div>
                        </div>
                      </div>
                    )}

                    {equipamentosVinculadosEncontrados.map(({ equipamento, motivos }) => (
                      <button
                        type="button"
                        key={equipamento.id}
                        onClick={() => setSelectedEquipamento(equipamento)}
                        className="w-full rounded-lg border border-slate-100 bg-slate-50/60 hover:bg-sky-50 hover:border-sky-100 px-3 py-3 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-start gap-3">
                          <div className="p-2 rounded-lg bg-white border border-slate-100 shrink-0">
                            {getTipoIcon(equipamento.tipo)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-bold text-slate-900 truncate">{showValue(equipamento.nome)}</p>
                              <span className="font-mono text-[11px] font-bold text-slate-500">{showValue(equipamento.patrimonio)}</span>
                            </div>
                            <p className="text-xs text-slate-500 mt-1">
                              {showValue(equipamento.tipo)} | Serial {showValue(equipamento.serialNumber)}
                            </p>
                            <p className="text-[11px] font-semibold text-sky-700 mt-1">
                              {motivos.join(' + ')}
                            </p>
                          </div>
                        </div>
                      </button>
                    ))}

                    {totalVinculos === 0 && !hasValue(equipamentoDetalhe.monitor) && !hasValue(equipamentoDetalhe.equipamentosVinculados) && (
                      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center">
                        <Layers size={24} className="mx-auto text-slate-300 mb-2" />
                        <p className="text-sm font-semibold text-slate-700">Nenhum equipamento vinculado encontrado</p>
                        <p className="text-xs text-slate-500 mt-1">Quando houver monitor, periferico ou ativo com mesmo responsavel/setor, ele aparecera aqui.</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
