'use client'

import { useState, useEffect } from 'react'
import DashboardLayout from '@/components/DashboardLayout'
import { Send, Upload, FileCheck, Play, RefreshCw, AlertCircle, CheckCircle, Plus, Trash2, Settings2, Smartphone, Timer, Coffee, Info, ChevronDown, Check, Clock, ChevronRight, ChevronLeft, MessageSquare, XCircle, GitFork as GitForkIcon, History as HistoryIcon, Layout as LayoutIcon, Image as ImageIcon, Link as LinkIcon } from 'lucide-react'
import * as XLSX from 'xlsx'
import axios from 'axios'
import Link from 'next/link'
import { createClient } from '@/utils/supabase'

interface Contact {
  name: string
  number: string
  variables: Record<string, string>
  status: 'PENDING' | 'SENDING' | 'SENT' | 'FAILED'
}

interface Instance {
  id: string
  name: string
  status: string
}

const WA_SERVER_URL = 'http://127.0.0.1:3001'
const CAMPAIGNS_STORAGE_KEY = 'wa-labs-campaign-history'

export default function DisparosPage() {
  const supabase = createClient()
  const [currentStep, setCurrentStep] = useState(1)
  const [contacts, setContacts] = useState<Contact[]>([])
  const [messages, setMessages] = useState<string[]>([''])
  const [isSending, setIsSending] = useState(false)
  const [progress, setProgress] = useState(0)
  const [showSuccessModal, setShowSuccessModal] = useState(false)
  const [selectedInstances, setSelectedInstances] = useState<string[]>([])
  const [instances, setInstances] = useState<Instance[]>([])
  
  // Excel Mappings
  const [headers, setHeaders] = useState<string[]>([])
  const [mapping, setMapping] = useState({
    name: '',
    number: '',
    extraVars: [] as string[]
  })
  const [rawFileData, setRawFileData] = useState<any[]>([])
  const [showMappingModal, setShowMappingModal] = useState(false)

  // Advanced Settings
  const [minDelay, setMinDelay] = useState(15)
  const [maxDelay, setMaxDelay] = useState(30)
  const [switchAfter, setSwitchAfter] = useState(10)
  const [pauseAfter, setPauseAfter] = useState(50)
  const [minPause, setMinPause] = useState(60)
  const [maxPause, setMaxPause] = useState(120)
  const [usePause, setUsePause] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  
  const [campaignStats, setCampaignStats] = useState({ sent: 0, failed: 0 })
  const [useFlow, setUseFlow] = useState(false)
  const [availableFlows, setAvailableFlows] = useState<any[]>([])
  const [selectedFlowId, setSelectedFlowId] = useState<string>('')

  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const res = await axios.get(`${WA_SERVER_URL}/instances`)
        setInstances(res.data)
        if (res.data.length > 0 && selectedInstances.length === 0) {
          setSelectedInstances([res.data[0].id])
        }
      } catch (e) {
        setInstances([{ id: 'demo', name: 'WhatsApp Default', status: 'CONNECTED' }])
      }
      fetchAvailableFlows()
    }
    fetchInitialData()
  }, [])

  const fetchAvailableFlows = async () => {
    const { data } = await supabase
      .from('message_flows')
      .select('id, name, steps')
      .order('created_at', { ascending: false })
    if (data) setAvailableFlows(data)
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result
        const wb = XLSX.read(bstr, { type: 'binary' })
        const wsname = wb.SheetNames[0]
        const ws = wb.Sheets[wsname]
        const data = XLSX.utils.sheet_to_json(ws) as any[]
        
        if (data.length > 0) {
          const fileHeaders = Object.keys(data[0])
          setHeaders(fileHeaders)
          setRawFileData(data)
          setShowMappingModal(true)
        }
      } catch (e) {
        alert('Erro ao ler arquivo Excel')
      }
    }
    reader.readAsBinaryString(file)
  }

  const applyMapping = () => {
    const parsedContacts = rawFileData.map((row: any) => ({
      name: row[mapping.name] || 'Cliente',
      number: String(row[mapping.number] || '').replace(/\D/g, ''),
      variables: mapping.extraVars.reduce((acc, v) => ({ ...acc, [v]: row[v] || '' }), {}),
      status: 'PENDING' as const
    }))
    setContacts(parsedContacts)
    setShowMappingModal(false)
    setCurrentStep(2)
  }

  const saveToHistory = async (sent: number, failed: number, duration: number) => {
    const usedInstanceNames = selectedInstances.map(id => instances.find(i => i.id === id)?.name || id)
    const record = {
      name: `Campanha ${new Date().toLocaleDateString('pt-BR')}`,
      total_contacts: contacts.length,
      sent,
      failed,
      status: 'COMPLETED',
      instance_names: usedInstanceNames,
    }

    try {
      await supabase.from('campaigns').insert(record)
      const localRecord = { ...record, id: Date.now().toString(36), durationSeconds: duration }
      const existing = localStorage.getItem(CAMPAIGNS_STORAGE_KEY)
      const history = existing ? JSON.parse(existing) : []
      localStorage.setItem(CAMPAIGNS_STORAGE_KEY, JSON.stringify([localRecord, ...history].slice(0, 50)))
    } catch (e) {
      console.error('Erro ao salvar história:', e)
    }
  }

  const startCampaign = async () => {
    const hasActiveMessages = messages.filter(m => m.trim()).length > 0
    if (selectedInstances.length === 0 || contacts.length === 0 || (!useFlow && !hasActiveMessages) || (useFlow && !selectedFlowId)) {
      alert("Complete todos os passos antes de iniciar.")
      return
    }
    
    setIsSending(true)
    setProgress(0)
    console.log("Iniciando campanha...", { 
        totalContatos: contacts.length, 
        instanciasSelecionadas: selectedInstances.length,
        usarFluxo: useFlow,
        flowId: selectedFlowId
    })
    
    if (contacts.length === 0) {
        console.warn("Lista de contatos vazia. Abortando.")
        setIsSending(false)
        setShowSuccessModal(true)
        return
    }
    
    const startTimeCampaign = Date.now()
    let currentInstanceIdx = 0
    let messagesSinceSwitch = 0
    
    // Usar variáveis locais para estatísticas precisas dentro do loop
    let localSent = 0
    let localFailed = 0
    setCampaignStats({ sent: 0, failed: 0 })
    
    const activeMessages = messages.filter(m => m.trim() !== '')

    for (let i = 0; i < contacts.length; i++) {
      // Verificamos o estado via ref ou o próprio loop se não for interrompido
      // Como o loop é contínuo nesta execução, apenas prosseguimos.

      if (messagesSinceSwitch >= switchAfter && selectedInstances.length > 1) {
        currentInstanceIdx = (currentInstanceIdx + 1) % selectedInstances.length
        messagesSinceSwitch = 0
      }

      const instanceId = selectedInstances[currentInstanceIdx]
      const contact = contacts[i]
      
      setContacts(prev => prev.map((c, idx) => idx === i ? { ...c, status: 'SENDING' } : c))

      try {
        let bodyContent = ''
        let buttons = []
        let mediaUrl = ''
        
        if (useFlow && selectedFlowId) {
          const flow = availableFlows.find(f => f.id === selectedFlowId)
          if (flow?.steps?.executionMap?.mother) {
            const mother = flow.steps.executionMap.mother
            const variations = mother.variations || []
            bodyContent = variations[Math.floor(Math.random() * variations.length)] || ''
            buttons = mother.buttons || []
            mediaUrl = mother.mediaUrl || ''
          }
        } else {
          bodyContent = activeMessages[Math.floor(Math.random() * activeMessages.length)] || ''
        }
        
        let finalMessage = bodyContent
        Object.entries(contact.variables).forEach(([key, val]) => {
          finalMessage = finalMessage.replace(new RegExp(`{{${key}}}`, 'g'), String(val))
        })
        finalMessage = finalMessage.replace(/{{name}}/g, contact.name)

        const payload: any = {
          id: instanceId,
          number: contact.number,
          message: finalMessage,
        }

        if (mediaUrl) {
          payload.media_url = mediaUrl
          // Infer type from URL
          const ext = mediaUrl.split('.').pop()?.toLowerCase()
          if (['mp3', 'ogg', 'wav'].includes(ext || '')) payload.media_type = 'audio'
          else if (['mp4', 'mov', 'avi'].includes(ext || '')) payload.media_type = 'video'
          else if (['pdf', 'doc', 'docx', 'xls', 'xlsx'].includes(ext || '')) payload.media_type = 'document'
          else payload.media_type = 'image'
        }

        if (useFlow && buttons.length > 0) {
          payload.buttons = buttons.map((b: any) => ({
            id: b.id,
            text: b.title
          }))
          payload.flow_id = selectedFlowId 
        }

        console.log(`[${i+1}/${contacts.length}] Enviando para ${contact.number}:`, payload)
        await axios.post(`${WA_SERVER_URL}/message/send`, payload)
        setContacts(prev => prev.map((c, idx) => idx === i ? { ...c, status: 'SENT' } : c))
        messagesSinceSwitch++; 
        localSent++;
        setCampaignStats({ sent: localSent, failed: localFailed })
      } catch (error: any) {
        localFailed++;
        console.error('Erro ao enviar mensagem:', error.response?.data || error.message || error);
        setContacts(prev => prev.map((c, idx) => idx === i ? { ...c, status: 'FAILED' } : c))
        setCampaignStats({ sent: localSent, failed: localFailed })
      }

      setProgress(Math.round(((i + 1) / contacts.length) * 100))

      if (usePause && localSent > 0 && localSent % pauseAfter === 0) {
        const pauseTime = Math.floor(Math.random() * (maxPause - minPause + 1) + minPause)
        console.log(`Pausando campanha por ${pauseTime} segundos...`);
        await new Promise(resolve => setTimeout(resolve, pauseTime * 1000))
      } else if (i < contacts.length - 1) {
        const delayTime = Math.floor(Math.random() * (maxDelay - minDelay + 1) + minDelay)
        console.log(`Aguardando delay de ${delayTime} segundos...`);
        await new Promise(resolve => setTimeout(resolve, delayTime * 1000)) 
      }
    }

    const duration = Math.round((Date.now() - startTimeCampaign) / 1000)
    saveToHistory(localSent, localFailed, duration)
    setIsSending(false)
    setShowSuccessModal(true) // AGORA SIM
  }

  const steps = [
    { n: 1, label: 'Contatos', icon: Upload },
    { n: 2, label: 'Conteúdo', icon: Send },
    { n: 3, label: 'Aparelhos', icon: Smartphone },
    { n: 4, label: 'Disparo', icon: Play },
  ]

  return (
    <DashboardLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex items-center justify-between border-b border-gray-100 pb-4">
          <div>
            <h1 className="text-lg font-semibold text-gray-900 tracking-tight">Nova Campanha</h1>
            <p className="text-[11px] text-gray-500 mt-0.5">Siga as etapas para configurar seu disparo em massa.</p>
          </div>
          
          {/* Step Indicator */}
          <div className="flex items-center gap-1.5 bg-gray-50 p-1.5 rounded-2xl border border-gray-100">
             {steps.map(s => (
               <div key={s.n} className={`flex items-center gap-2 px-3 py-1.5 rounded-xl transition-all ${currentStep === s.n ? 'bg-white shadow-sm border border-gray-100' : 'opacity-40'}`}>
                  <s.icon className={`h-3.5 w-3.5 ${currentStep === s.n ? 'text-emerald-600' : 'text-gray-400'}`} />
                  <span className={`text-[10px] font-bold uppercase tracking-widest ${currentStep === s.n ? 'text-gray-900' : 'text-gray-400'}`}>{s.label}</span>
               </div>
             ))}
          </div>
        </header>

        <div className="pt-4">
          {/* ===================== STEP 1: CONTACTS ===================== */}
          {currentStep === 1 && (
            <div className="bg-white rounded-3xl border border-gray-100 p-10 shadow-sm animate-in fade-in slide-in-from-bottom-4 duration-500">
               <div className="max-w-md mx-auto text-center space-y-6">
                 <div className="w-20 h-20 bg-emerald-50 rounded-[2.5rem] flex items-center justify-center mx-auto mb-6">
                    <Upload className="h-10 w-10 text-emerald-600" />
                 </div>
                 <h2 className="text-2xl font-black text-gray-900 tracking-tight">Importar Lista de Contatos</h2>
                 <p className="text-gray-500 text-sm leading-relaxed">Carregue um arquivo Excel (.xlsx) com seus números. Você poderá mapear os campos personalizados em seguida.</p>
                 
                 <label className="flex flex-col items-center justify-center w-full h-40 border-2 border-dashed border-gray-200 rounded-[2rem] cursor-pointer bg-gray-50/50 hover:bg-emerald-50/20 hover:border-emerald-200 transition-all group">
                    <div className="flex flex-col items-center justify-center pt-5 pb-6">
                       <Plus className="w-10 h-10 mb-4 text-gray-300 group-hover:text-emerald-500 transition-all" />
                       <p className="mb-2 text-xs font-black text-gray-400 uppercase tracking-widest">Clique para selecionar</p>
                       <p className="text-[10px] text-gray-400 italic">Formato suportado: .XLSX</p>
                    </div>
                    <input type="file" className="hidden" accept=".xlsx" onChange={handleFileUpload} />
                 </label>

                 {contacts.length > 0 && (
                   <div className="mt-8 flex items-center justify-center gap-3">
                      <div className="flex items-center gap-2 px-4 py-2 bg-emerald-50 text-emerald-700 rounded-full text-xs font-bold border border-emerald-100">
                        <CheckCircle className="h-4 w-4" /> {contacts.length} Contatos Carregados
                      </div>
                      <button onClick={() => setCurrentStep(2)} className="text-xs font-black text-gray-400 hover:text-emerald-600 uppercase tracking-widest transition-all">Próximo Passo &rarr;</button>
                   </div>
                 )}
               </div>
            </div>
          )}

          {/* ===================== STEP 2: CONTENT ===================== */}
          {currentStep === 2 && (
            <div className="max-w-3xl mx-auto space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
              <div className="bg-white rounded-[2.5rem] border border-gray-100 p-8 shadow-sm">
                <div className="flex items-center justify-between mb-8 pb-4 border-b border-gray-50">
                   <div>
                     <h2 className="text-xl font-black text-gray-900 tracking-tight">O que será enviado?</h2>
                     <p className="text-[11px] text-gray-400 font-medium uppercase tracking-widest">Defina o texto principal ou fluxo interativo</p>
                   </div>
                   
                   <div className="flex items-center gap-1 bg-gray-50 p-1 rounded-xl border border-gray-100">
                      <button 
                        onClick={() => setUseFlow(false)}
                        className={`px-4 py-2 rounded-lg text-[10px] font-black tracking-widest transition-all ${!useFlow ? 'bg-white text-gray-900 shadow-sm border border-gray-100' : 'text-gray-400 hover:text-gray-600'}`}
                      >
                        TEXTO SIMPLES
                      </button>
                      <button 
                         onClick={() => setUseFlow(true)}
                         className={`px-4 py-2 rounded-lg text-[10px] font-black tracking-widest transition-all ${useFlow ? 'bg-white text-gray-900 shadow-sm border border-gray-100' : 'text-gray-400 hover:text-gray-600'}`}
                      >
                        MODELO VISUAL
                      </button>
                   </div>
                </div>

                {!useFlow ? (
                  <div className="space-y-6">
                    {messages.map((msg, idx) => (
                      <div key={idx} className="relative group">
                        <textarea 
                          value={msg}
                          onChange={(e) => {
                            const newMsgs = [...messages]
                            newMsgs[idx] = e.target.value
                            setMessages(newMsgs)
                          }}
                          placeholder="Escreva sua mensagem aqui... Use {{name}} para o nome do contato."
                          className="w-full h-40 p-6 bg-gray-50 border-2 border-transparent rounded-[2rem] text-sm text-gray-800 placeholder:text-gray-300 focus:bg-white focus:border-emerald-500/20 focus:ring-4 focus:ring-emerald-500/10 transition-all outline-none resize-none leading-relaxed font-medium"
                        />
                        <div className="absolute bottom-4 right-4 flex items-center gap-2">
                           <span className="text-[10px] font-mono text-gray-300">#{idx + 1}</span>
                           {messages.length > 1 && (
                             <button 
                               onClick={() => setMessages(messages.filter((_, i) => i !== idx))}
                               className="p-2 bg-white border border-gray-100 text-red-500 rounded-xl shadow-sm hover:bg-red-50 transition-all"
                             >
                               <Trash2 className="h-4 w-4" />
                             </button>
                           )}
                        </div>
                      </div>
                    ))}
                    <button 
                      onClick={() => setMessages([...messages, ''])}
                      className="w-full py-3 rounded-2xl border-2 border-dashed border-gray-100 text-[10px] font-bold text-gray-400 hover:border-emerald-200 hover:text-emerald-600 hover:bg-emerald-50/10 transition-all uppercase tracking-widest"
                    >
                      + Adicionar Variação de Texto
                    </button>
                  </div>
                ) : (
                  <div className="space-y-6 animate-in slide-in-from-bottom-2 duration-300">
                    <div className="bg-emerald-50/20 p-8 rounded-[2.5rem] border border-emerald-100/50 shadow-inner">
                      <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-emerald-500 rounded-2xl flex items-center justify-center shadow-lg shadow-emerald-200">
                            <GitForkIcon className="h-5 w-5 text-white" />
                          </div>
                          <div>
                            <label className="text-sm font-black text-emerald-900 uppercase tracking-widest block">Meus Modelos Visuais</label>
                            <p className="text-[10px] text-emerald-600/60 font-bold uppercase tracking-widest">Escolha um fluxo para disparar</p>
                          </div>
                        </div>
                        <button 
                          onClick={fetchAvailableFlows}
                          className="w-10 h-10 bg-white border border-emerald-100 text-emerald-600 rounded-xl flex items-center justify-center hover:bg-emerald-50 transition-all shadow-sm"
                          title="Atualizar Lista"
                        >
                          <RefreshCw className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="relative group mb-6">
                        <select 
                          className="w-full bg-white border-2 border-emerald-100 rounded-2xl p-5 text-sm font-black text-gray-700 shadow-sm focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 transition-all appearance-none cursor-pointer outline-none"
                          value={selectedFlowId}
                          onChange={(e) => setSelectedFlowId(e.target.value)}
                        >
                          <option value="">-- SELECIONE SEU FLUXOGRAMA --</option>
                          {availableFlows.map(flow => (
                            <option key={flow.id} value={flow.id}>{flow.name.toUpperCase()}</option>
                          ))}
                        </select>
                        <ChevronDown className="absolute right-6 top-1/2 -translate-y-1/2 h-6 w-6 text-emerald-400 group-hover:text-emerald-600 transition-colors pointer-events-none" />
                      </div>
                      
                      {selectedFlowId && (
                        <div className="bg-white rounded-[2rem] p-8 border border-emerald-100 shadow-xl animate-in zoom-in-95 duration-500">
                           <div className="flex items-center justify-between mb-6 border-b border-gray-50 pb-4">
                              <div className="flex items-center gap-2">
                                <CheckCircle className="h-5 w-5 text-emerald-500" />
                                <span className="text-xs font-black text-gray-500 uppercase tracking-widest">Resumo do Disparo Ativo</span>
                              </div>
                              <div className="px-4 py-1.5 bg-gray-50 rounded-full text-[9px] font-black text-gray-400 uppercase tracking-widest border border-gray-100">
                                Fluxo ID: #{selectedFlowId.slice(0, 8)}
                              </div>
                           </div>
                           
                           <div className="space-y-6">
                             {(() => {
                               const flow = availableFlows.find(f => f.id === selectedFlowId)
                               const mother = flow?.steps?.executionMap?.mother
                               if (!mother) return <p className="text-red-400 text-xs font-bold text-center py-4">Este fluxo não possui um Nó inicial configurado.</p>
                               
                               return (
                                 <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                                   <div className="space-y-4">
                                      <label className="text-[10px] font-black text-emerald-600 uppercase tracking-widest flex items-center gap-2">
                                        <HistoryIcon className="h-3.5 w-3.5" /> Variações da Mensagem Mãe ({mother.variations?.length || 0})
                                      </label>
                                      <div className="space-y-2 max-h-60 overflow-y-auto pr-2 custom-scrollbar">
                                        {mother.variations?.map((v: string, idx: number) => (
                                          <div key={idx} className="bg-gray-50 p-4 rounded-2xl border border-gray-100 relative group/var hover:border-emerald-200 transition-all">
                                            <span className="absolute top-2 right-4 text-[9px] font-mono text-gray-300">VAR #{idx + 1}</span>
                                            <p className="text-xs text-gray-600 font-medium leading-relaxed italic">"{v || '(Vazio)'}"</p>
                                          </div>
                                        ))}
                                      </div>
                                   </div>

                                   <div className="space-y-6">
                                      <div className="space-y-3">
                                         <label className="text-[10px] font-black text-emerald-600 uppercase tracking-widest flex items-center gap-2">
                                           <LayoutIcon className="h-3.5 w-3.5" /> Botões Interativos
                                         </label>
                                         <div className="flex flex-wrap gap-2">
                                            {mother.buttons?.length > 0 ? mother.buttons.map((btn: any, idx: number) => (
                                              <div key={idx} className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-[10px] font-black tracking-widest uppercase shadow-lg shadow-emerald-100 border-b-4 border-emerald-800">
                                                {btn.title}
                                              </div>
                                            )) : (
                                              <p className="text-[10px] text-gray-400 italic">Sem botões configurados.</p>
                                            )}
                                         </div>
                                      </div>

                                      {mother.mediaUrl && (
                                        <div className="space-y-3 pt-4 border-t border-gray-50">
                                          <label className="text-[10px] font-black text-emerald-600 uppercase tracking-widest flex items-center gap-2">
                                            <ImageIcon className="h-3.5 w-3.5" /> Mídia Anexada
                                          </label>
                                          <div className="flex items-center gap-3 bg-gray-50 p-3 rounded-2xl border border-gray-100">
                                             <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center">
                                                <ImageIcon className="h-4 w-4 text-emerald-500" />
                                             </div>
                                             <div className="flex-1 min-w-0">
                                                <p className="text-[10px] font-black text-gray-900 uppercase truncate">{mother.mediaUrl}</p>
                                                <p className="text-[9px] text-gray-400 font-bold uppercase">Arquivo de Mídia selecionado</p>
                                             </div>
                                          </div>
                                        </div>
                                      )}
                                   </div>
                                 </div>
                               )
                             })()}
                           </div>
                        </div>
                      )}

                      {!selectedFlowId && (
                        <div className="text-center py-12 border-2 border-dashed border-emerald-100 rounded-[2rem] bg-emerald-50/10">
                           <LayoutIcon className="h-12 w-12 text-emerald-200 mx-auto mb-4" />
                           <p className="text-[11px] font-black text-emerald-800 uppercase tracking-[0.2em]">Selecione um modelo acima para ver o resumo</p>
                        </div>
                      )}
                    </div>
                    
                    <Link 
                      href="/fluxogramas"
                      className="flex items-center justify-center gap-3 py-4 bg-gray-50 rounded-3xl border border-gray-100 text-gray-500 hover:text-emerald-600 font-black text-[10px] uppercase tracking-[0.15em] transition-all hover:bg-white hover:shadow-xl hover:-translate-y-1"
                    >
                      <Plus className="h-4 w-4" /> Criar ou Editar Meus Fluxogramas
                    </Link>
                  </div>
                )}
              </div>

              {/* Navigation */}
              <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm">
                <div className="flex gap-3">
                  <button onClick={() => setCurrentStep(1)} className="flex-1 py-3 text-[11px] font-bold text-gray-400 hover:text-gray-900 border border-gray-100 rounded-xl transition-all">Voltar</button>
                  <button onClick={() => setCurrentStep(3)} className="btn-primary flex-[2] py-3 text-[11px] font-bold uppercase tracking-widest shadow-lg shadow-emerald-200">Próximo Passo</button>
                </div>
              </div>
            </div>
          )}

          {/* ===================== STEP 3: INSTANCES ===================== */}
          {currentStep === 3 && (
            <div className="bg-white rounded-[2.5rem] border border-gray-100 p-10 shadow-sm animate-in fade-in slide-in-from-right-4 duration-300 max-w-2xl mx-auto">
              <h2 className="text-2xl font-black text-gray-900 tracking-tight mb-2 text-center">Aparelhos Selecionados</h2>
              <p className="text-gray-500 text-sm mb-10 italic text-center">O sistema irá rotacionar as mensagens entre os números selecionados para evitar bloqueios.</p>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-10">
                {instances.map(inst => {
                  const isSelected = selectedInstances.includes(inst.id)
                  return (
                    <button
                      key={inst.id}
                      onClick={() => setSelectedInstances(prev => 
                        prev.includes(inst.id) ? prev.filter(i => i !== inst.id) : [...prev, inst.id]
                      )}
                      className={`flex items-center gap-4 p-5 rounded-3xl border-2 transition-all ${isSelected ? 'bg-emerald-50 border-emerald-500 shadow-lg shadow-emerald-500/10' : 'bg-white border-gray-50 hover:bg-gray-50'}`}
                    >
                      <div className={`p-3 rounded-2xl ${isSelected ? 'bg-emerald-500 text-white' : 'bg-gray-100 text-gray-400'}`}>
                        <Smartphone className="h-5 w-5" />
                      </div>
                      <div className="text-left">
                        <p className={`text-sm font-black ${isSelected ? 'text-emerald-900' : 'text-gray-700'}`}>{inst.name}</p>
                        <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-tighter">{inst.status}</span>
                      </div>
                      {isSelected && <CheckCircle className="h-5 w-5 text-emerald-600 ml-auto" />}
                    </button>
                  )
                })}
              </div>

              <div className="flex gap-4">
                <button onClick={() => setCurrentStep(2)} className="flex-1 py-4 text-[11px] font-black uppercase tracking-widest text-gray-400 hover:text-gray-900 transition-all">Voltar</button>
                <button onClick={() => setCurrentStep(4)} className="btn-primary flex-[2] py-4 text-[11px] font-black uppercase tracking-widest shadow-2xl shadow-emerald-200">Avançar para o Resumo</button>
              </div>
            </div>
          )}

          {/* ===================== STEP 4: SUMMARY & START ===================== */}
          {currentStep === 4 && (
            <div className="max-w-2xl mx-auto space-y-6 animate-in zoom-in-95 duration-500">
               <div className="bg-white rounded-[2.5rem] border border-gray-100 p-10 shadow-2xl relative overflow-hidden">
                  <div className="absolute top-0 right-0 p-8">
                     <Play className="h-16 w-16 text-emerald-500/10" />
                  </div>
                  
                  <h2 className="text-3xl font-black text-gray-900 tracking-tight mb-8">Tudo pronto!</h2>
                  
                  <div className="grid grid-cols-2 gap-6 mb-10">
                     <div className="bg-gray-50 rounded-3xl p-6">
                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Público Alvo</span>
                        <div className="flex items-center gap-2">
                           <FileCheck className="h-5 w-5 text-emerald-600" />
                           <span className="text-xl font-black text-gray-900">{contacts.length} Contatos</span>
                        </div>
                     </div>
                     <div className="bg-gray-50 rounded-3xl p-6">
                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-2">Infraestrutura</span>
                        <div className="flex items-center gap-2">
                           <Smartphone className="h-5 w-5 text-emerald-600" />
                           <span className="text-xl font-black text-gray-900">{selectedInstances.length} Números</span>
                        </div>
                     </div>
                  </div>

                  <div className="space-y-4">
                     <button 
                       disabled={isSending}
                       onClick={() => setShowAdvanced(!showAdvanced)} 
                       className="flex items-center gap-2 text-[10px] font-black text-gray-400 hover:text-emerald-600 transition-all uppercase tracking-widest mb-2"
                     >
                       <Settings2 className="h-3.5 w-3.5" /> Configurações Avançadas {showAdvanced ? <ChevronDown className="h-3 w-3 rotate-180" /> : <ChevronRight className="h-3 w-3" />}
                     </button>

                     {showAdvanced && (
                        <div className="bg-gray-50 rounded-3xl p-8 grid grid-cols-2 gap-8 border border-gray-100 animate-in slide-in-from-top-4 duration-300">
                           <div className="space-y-4">
                              <div className="flex items-center justify-between">
                                 <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest flex items-center gap-2"><Timer className="h-3 w-3" /> Delay (Sec)</label>
                                 <span className="text-[10px] font-bold text-emerald-600">{minDelay}-{maxDelay}</span>
                              </div>
                              <input type="range" min="5" max="60" value={minDelay} onChange={(e) => setMinDelay(Number(e.target.value))} className="w-full accent-emerald-500" />
                           </div>

                           <div className="space-y-4">
                              <div className="flex items-center justify-between">
                                 <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest flex items-center gap-2"><RefreshCw className="h-3 w-3" /> Rodar Números</label>
                                 <span className="text-[10px] font-bold text-emerald-600">A cada {switchAfter} msgs</span>
                              </div>
                              <input type="number" value={switchAfter} onChange={(e) => setSwitchAfter(Number(e.target.value))} className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2 text-xs font-bold" />
                           </div>
                        </div>
                     )}

                     {!isSending ? (
                       <button 
                        onClick={startCampaign}
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-6 rounded-[2rem] font-black uppercase text-sm tracking-[0.2em] shadow-[0_20px_40px_-10px_rgba(16,185,129,0.3)] transition-all active:scale-95 flex items-center justify-center gap-3"
                       >
                         <Play className="h-6 w-6 fill-current" /> Iniciar Disparo em Massa
                       </button>
                     ) : (
                       <div className="space-y-6 py-4">
                          <div className="flex items-center justify-between px-2">
                             <div className="flex items-center gap-3">
                                <div className="animate-spin rounded-full h-5 w-5 border-2 border-emerald-500 border-t-transparent" />
                                <span className="text-sm font-black text-gray-900 uppercase tracking-widest">Enviando...</span>
                             </div>
                             <span className="text-xl font-black text-emerald-600">{progress}%</span>
                          </div>
                          <div className="w-full h-4 bg-gray-100 rounded-full overflow-hidden">
                             <div className="h-full bg-emerald-500 transition-all duration-500 ease-out shadow-[0_0_20px_rgba(16,185,129,0.5)]" style={{ width: `${progress}%` }} />
                          </div>
                          <p className="text-center text-[10px] font-bold text-gray-400 uppercase tracking-[0.2em]">Não feche esta aba durante o processo.</p>
                       </div>
                     )}
                  </div>
               </div>

               <div className="flex justify-center gap-2">
                  <div className="flex items-center gap-2 px-4 py-2 bg-emerald-50 text-emerald-700 rounded-full text-[10px] font-black uppercase tracking-tighter border border-emerald-100">
                    <CheckCircle className="h-3 w-3" /> Latência Ativada
                  </div>
                  <div className="flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-700 rounded-full text-[10px] font-black uppercase tracking-tighter border border-blue-100">
                    <Smartphone className="h-3 w-3" /> Rodízio de IP
                  </div>
               </div>
            </div>
          )}
        </div>

        {/* --- MODALS --- */}
        {showMappingModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-gray-900/40 backdrop-blur-sm animate-in fade-in duration-300">
             <div className="bg-white rounded-[3rem] p-10 max-w-xl w-full shadow-2xl border border-gray-100 animate-in zoom-in-95 duration-300">
                <h3 className="text-2xl font-black text-gray-900 mb-2">Mapear Colunas</h3>
                <p className="text-gray-500 text-sm mb-8">Diga ao sistema em qual coluna do seu Excel está o Nome e o WhatsApp.</p>
                
                <div className="space-y-6">
                   <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                         <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Coluna: Nome</label>
                         <select className="w-full bg-gray-50 border-2 border-transparent rounded-2xl p-4 text-sm font-bold focus:bg-white focus:border-emerald-500 transition-all" value={mapping.name} onChange={(e) => setMapping({...mapping, name: e.target.value})}>
                            <option value="">Selecione...</option>
                            {headers.map(h => <option key={h} value={h}>{h}</option>)}
                         </select>
                      </div>
                      <div className="space-y-2">
                         <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Coluna: WhatsApp</label>
                         <select className="w-full bg-gray-50 border-2 border-transparent rounded-2xl p-4 text-sm font-bold focus:bg-white focus:border-emerald-500 transition-all" value={mapping.number} onChange={(e) => setMapping({...mapping, number: e.target.value})}>
                            <option value="">Selecione...</option>
                            {headers.map(h => <option key={h} value={h}>{h}</option>)}
                         </select>
                      </div>
                   </div>

                   <button onClick={applyMapping} className="w-full bg-gray-900 text-white py-5 rounded-2xl font-black uppercase text-xs tracking-widest hover:bg-emerald-600 transition-all shadow-xl">Confirmar Mapeamento</button>
                </div>
             </div>
          </div>
        )}

        {showSuccessModal && !isSending && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-emerald-900/20 backdrop-blur-md animate-in fade-in duration-500">
             <div className="bg-white rounded-[4rem] p-12 max-w-lg w-full shadow-2xl text-center space-y-8 animate-in zoom-in-95 duration-500">
                <div className="w-24 h-24 bg-emerald-100 rounded-full flex items-center justify-center mx-auto shadow-inner">
                   <CheckCircle className="h-12 w-12 text-emerald-600" />
                </div>
                <div>
                   <h3 className="text-3xl font-black text-gray-900 tracking-tight">
                     {campaignStats.sent > 0 ? 'Campanha Concluída!' : 'Campanha Finalizada'}
                   </h3>
                   <p className="text-gray-500 text-sm mt-2 font-medium">
                     {campaignStats.sent > 0 
                        ? 'Todas as mensagens foram processadas com sucesso.' 
                        : 'O processamento terminou, mas verifique os logs no console pois nada foi enviado.'}
                   </p>
                </div>
                <div className="grid grid-cols-2 gap-4">
                   <div className="p-4 bg-gray-50 rounded-3xl border border-gray-100">
                      <p className="text-2xl font-black text-emerald-600">{campaignStats.sent}</p>
                      <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Enviados</p>
                   </div>
                   <div className="p-4 bg-gray-50 rounded-3xl border border-gray-100">
                      <p className="text-2xl font-black text-gray-900">
                        {contacts.length > 0 ? Math.round((campaignStats.sent / contacts.length) * 100) : 0}%
                      </p>
                      <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Sucesso</p>
                   </div>
                </div>
                <button onClick={() => { setShowSuccessModal(false); setCurrentStep(1); setContacts([]) }} className="w-full bg-emerald-600 text-white py-5 rounded-[2rem] font-black uppercase text-xs tracking-widest hover:bg-emerald-700 transition-all shadow-xl shadow-emerald-200">Voltar ao Início</button>
             </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
