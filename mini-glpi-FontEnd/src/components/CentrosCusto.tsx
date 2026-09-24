import {userMessage} from '../utils/apiErrors';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { 
  Plus, 
  Search, 
  Layers, 
  TrendingUp, 
  AlertTriangle, 
  DollarSign, 
  X,
  PieChart
} from 'lucide-react';
import { CentroCusto } from '../types';

interface CentrosCustoProps {
  centrosCusto: CentroCusto[];
  loading: boolean;
  onAddCentroCusto: (novo: Omit<CentroCusto, 'id'>) => Promise<void>;
  onSetCentroCustoLimit?: (centroCusto: CentroCusto, limite: number) => Promise<void> | void;
}

export default function CentrosCusto({
  centrosCusto,
  loading,
  onAddCentroCusto,
  onSetCentroCustoLimit
}: CentrosCustoProps) {
  const [search, setSearch] = useState('');
  
  // Modal states
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingLimitId, setEditingLimitId] = useState<number | null>(null);
  const [editingLimitValue, setEditingLimitValue] = useState('');
  const [savingLimitId, setSavingLimitId] = useState<number | null>(null);

  // Form states
  const [nome, setNome] = useState('');
  const [codigo, setCodigo] = useState('');
  const [limiteOrcamento, setLimiteOrcamento] = useState('');

  const filtered = centrosCusto.filter(cc => {
    return cc.nome.toLowerCase().includes(search.toLowerCase()) ||
           cc.codigo.toLowerCase().includes(search.toLowerCase());
  });

  const parseMoney = (value: unknown) => {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : 0;
    }

    const cleanValue = String(value ?? '').trim().replace(/[^\d,.-]/g, '');
    const normalizedValue = cleanValue.includes(',')
      ? cleanValue.replace(/\./g, '').replace(',', '.')
      : /^\d{1,3}(\.\d{3})+$/.test(cleanValue)
        ? cleanValue.replace(/\./g, '')
      : cleanValue;
    const parsedValue = Number(normalizedValue);
    return Number.isFinite(parsedValue) ? parsedValue : 0;
  };

  const handleOpenModal = () => {
    setErrorMsg(null);
    setNome('');
    setCodigo('');
    setLimiteOrcamento('');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!nome.trim() || !codigo.trim()) {
      setErrorMsg('Por favor, preencha o Nome e o Código do Centro de Custo.');
      return;
    }

    setSubmitting(true);
    try {
      await onAddCentroCusto({
        nome: nome.trim(),
        codigo: codigo.trim(),
        limiteOrcamento: parseMoney(limiteOrcamento)
      });
      setShowModal(false);
    } catch (err: any) {
      setErrorMsg(userMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartLimitEdit = (cc: CentroCusto) => {
    setErrorMsg(null);
    setEditingLimitId(cc.id);
    setEditingLimitValue(parseMoney(cc.limiteOrcamento) > 0 ? String(cc.limiteOrcamento) : '');
  };

  const handleCancelLimitEdit = () => {
    setEditingLimitId(null);
    setEditingLimitValue('');
  };

  const handleSaveLimit = async (cc: CentroCusto) => {
    if (!onSetCentroCustoLimit) return;

    const parsedLimit = parseMoney(editingLimitValue);
    if (parsedLimit <= 0) {
      setErrorMsg('Informe um limite de orçamento maior que zero.');
      return;
    }

    setSavingLimitId(cc.id);
    setErrorMsg(null);
    try {
      await onSetCentroCustoLimit(cc, parsedLimit);
      handleCancelLimitEdit();
    } catch (err: any) {
      setErrorMsg(userMessage(err));
    } finally {
      setSavingLimitId(null);
    }
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(parseMoney(val));
  };

  return (
    <div id="centros-custo-module" className="space-y-6 animate-fade-in">
      
      {/* Header section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Centros de Custo</h2>
          <p className="text-sm text-slate-500">Defina departamentos orçamentários para associar compras e ativos.</p>
        </div>
        <button
          id="btn-novo-cc"
          onClick={handleOpenModal}
          className="inline-flex items-center gap-2 px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm rounded-xl border border-transparent shadow shadow-sky-600/20 hover:shadow-md cursor-pointer transition-all hover:-translate-y-0.5"
        >
          <Plus size={18} />
          Novo Centro de Custo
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
            placeholder="Buscar por departamento ou código (Ex: TI-01)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="block w-full pl-10 pr-3 py-2 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm transition-all bg-slate-50/50"
          />
        </div>
      </div>

      {/* Table listing */}
      <div className="bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 flex flex-col items-center gap-3">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-sky-600"></div>
            <span className="text-xs text-slate-500">Buscando centros de custo...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-16 text-center text-slate-500">
            <Layers size={40} className="mx-auto text-slate-300 mb-3" />
            <p className="font-semibold text-slate-700">Nenhum departamento registrado</p>
            <p className="text-xs mt-1">Clique em 'Novo Centro de Custo' para iniciar o mapeamento.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="px-6 py-4">Centro de Custo</th>
                  <th className="px-6 py-4">Código Interno</th>
                  <th className="px-6 py-4 text-right">Limite de Orçamento Definido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filtered.map((cc) => {
                  const limiteAtual = parseMoney(cc.limiteOrcamento);
                  const isEditingLimit = editingLimitId === cc.id;

                  return (
                    <tr key={cc.id} className="hover:bg-slate-50/40 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-sky-600">
                            <Layers size={18} />
                          </div>
                          <div>
                            <p id={`cc-name-${cc.id}`} className="font-semibold text-slate-900">{cc.nome}</p>
                            <p className="text-[10px] text-slate-500">ID Identificador: {cc.id}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 font-mono text-xs font-bold text-slate-600">
                        {cc.codigo}
                      </td>
                      <td className="px-6 py-4 text-right">
                        {isEditingLimit ? (
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2">
                            <input name="editingLimitValue"
                              type="text"
                              inputMode="decimal"
                              value={editingLimitValue}
                              onChange={(e) => setEditingLimitValue(e.target.value)}
                              placeholder="Ex: 50.000,00"
                              className="w-full sm:w-36 px-3 py-2 border border-slate-200 rounded-xl text-sm text-right font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleSaveLimit(cc)}
                                disabled={savingLimitId === cc.id}
                                className="px-3 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {savingLimitId === cc.id ? 'Salvando...' : 'Salvar'}
                              </button>
                              <button
                                type="button"
                                onClick={handleCancelLimitEdit}
                                className="px-3 py-2 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 text-xs font-bold transition-colors cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col items-end gap-1.5">
                            <span className="font-mono text-sm font-bold text-emerald-700">
                              {formatCurrency(limiteAtual)}
                            </span>
                            {onSetCentroCustoLimit && (
                              <button
                                type="button"
                                onClick={() => handleStartLimitEdit(cc)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                                  limiteAtual <= 0
                                    ? 'bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-100'
                                    : 'bg-sky-50 text-sky-700 hover:bg-sky-100 border-sky-100'
                                }`}
                              >
                                <DollarSign size={12} />
                                {limiteAtual <= 0 ? 'Definir limite' : 'Editar limite'}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Creation Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-100 max-w-md w-full animate-fade-in">
            
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-950 flex items-center gap-2">
                <Layers size={18} className="text-sky-600" />
                Criar Centro de Custo
              </h3>
              <button 
                onClick={() => setShowModal(false)}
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
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome do Setor / Centro de Custo *
                </label>
                <input name="nome"
                  type="text"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex: Recursos Humanos"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Código de Identificação *
                </label>
                <input name="codigo"
                  type="text"
                  required
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  placeholder="Ex: RH-03"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Limite Orçamentário Anual (R$)
                </label>
                <input name="limiteOrcamento"
                  type="text"
                  inputMode="decimal"
                  value={limiteOrcamento}
                  onChange={(e) => setLimiteOrcamento(e.target.value)}
                  placeholder="Ex: 50000 ou 50.000,00"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                />
              </div>

              {/* Action buttons */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3.5">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-xl transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  id="btn-confirm-cc"
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl shadow cursor-pointer disabled:opacity-50 transition-all"
                >
                  {submitting ? 'Cadastrando...' : 'Cadastrar Setor'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
