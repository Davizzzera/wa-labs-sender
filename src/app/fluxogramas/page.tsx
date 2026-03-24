'use client'

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import ReactFlow, { 
  Background, 
  Controls, 
  useNodesState, 
  useEdgesState, 
  addEdge, 
  Handle, 
  Position,
  NodeProps,
  EdgeProps,
  getBezierPath,
  EdgeLabelRenderer,
  BaseEdge,
  Connection,
  XYPosition,
  Panel,
  BackgroundVariant
} from 'reactflow'
import 'reactflow/dist/style.css'

import DashboardLayout from '@/components/DashboardLayout'
import { createClient } from '@/utils/supabase'
import { 
  Plus, 
  Trash2, 
  GitFork, 
  X, 
  Type, 
  Save,
  MessageSquare,
  Settings,
  HelpCircle,
  Play,
  Copy,
  Layout,
  PlusCircle,
  History,
  Smartphone,
  Image as ImageIcon,
  FileText,
  Link
} from 'lucide-react'

// --- Custom Trigger Edge ---
const TriggerEdge = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  data,
}: EdgeProps) => {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetPosition,
    targetX,
    targetY,
  });

  const onEdgeClick = () => {
    const trigger = prompt("Defina a palavra ou ID do botão que ativa este caminho:", data?.trigger || "");
    if (trigger !== null) {
      data.onTriggerChange(id, trigger);
    }
  };

  return (
    <>
      <BaseEdge path={edgePath} markerEnd={markerEnd} style={{ ...style, strokeWidth: 3, stroke: '#10b981' }} />
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            fontSize: 10,
            pointerEvents: 'all',
          }}
          className="nodrag nopan"
        >
          <button
            onClick={onEdgeClick}
            className="bg-white border-2 border-emerald-500 text-emerald-700 px-3 py-1 rounded-full font-black uppercase tracking-tighter shadow-xl hover:scale-110 transition-transform flex items-center gap-1 active:scale-95"
          >
            {data?.trigger ? `Se responder: "${data.trigger}"` : "Configurar Gatilho"}
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  );
};

// --- Shared Media Section Component ---
const MediaSection = ({ mediaUrl, onChange }: { mediaUrl: string, onChange: (url: string) => void }) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="space-y-2">
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full py-2 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-2 border transition-all ${mediaUrl ? 'bg-emerald-50 border-emerald-100 text-emerald-600' : 'bg-gray-50 border-gray-100 text-gray-400 hover:text-gray-600'}`}
      >
        <ImageIcon className="h-3 w-3" /> {mediaUrl ? 'Mídia Anexada' : 'Adicionar Mídia'}
      </button>
      
      {isOpen && (
        <div className="bg-gray-50 p-3 rounded-xl border border-gray-100 space-y-2 animate-in slide-in-from-top-2">
          <label className="text-[9px] font-black text-gray-400 uppercase">URL da Imagem/Arquivo</label>
          <div className="flex gap-2">
            <input 
              value={mediaUrl}
              onChange={(e) => onChange(e.target.value)}
              className="flex-1 bg-white border border-gray-200 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-emerald-500"
              placeholder="https://..."
            />
            {mediaUrl && (
              <button onClick={() => onChange('')} className="text-red-400 hover:text-red-600">
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
          <p className="text-[8px] text-gray-400 italic">Dica: Use URLs de imagens diretas (png, jpg, mp4)</p>
        </div>
      )}
    </div>
  )
}

// --- Mother Node (Initial Messages) ---
const MotherNode = ({ data, id }: NodeProps) => {
  const [variations, setVariations] = useState<string[]>(data.variations || [''])
  const [buttons, setButtons] = useState<any[]>(data.buttons || [])
  const [mediaUrl, setMediaUrl] = useState(data.mediaUrl || '')

  const updateNodeData = (newData: any) => {
    data.onChange(id, newData)
  }

  const addVariation = () => {
    if (variations.length >= 5) return
    const newVars = [...variations, '']
    setVariations(newVars)
    updateNodeData({ ...data, variations: newVars, buttons, mediaUrl })
  }

  const removeVariation = (index: number) => {
    if (variations.length <= 1) return
    const newVars = variations.filter((_, i) => i !== index)
    setVariations(newVars)
    updateNodeData({ ...data, variations: newVars, buttons, mediaUrl })
  }

  const updateVariation = (index: number, val: string) => {
    const newVars = [...variations]
    newVars[index] = val
    setVariations(newVars)
    updateNodeData({ ...data, variations: newVars, buttons, mediaUrl })
  }

  const handleMediaChange = (url: string) => {
    setMediaUrl(url)
    updateNodeData({ ...data, variations, buttons, mediaUrl: url })
  }

  // Button logic
  const addButton = () => {
    if (buttons.length >= 3) return
    const newBtn = { id: Math.random().toString(36).substr(2, 5), title: 'Novo Botão' }
    const newBtns = [...buttons, newBtn]
    setButtons(newBtns)
    updateNodeData({ ...data, variations, buttons: newBtns, mediaUrl })
  }

  const removeButton = (btnId: string) => {
    const newBtns = buttons.filter((b: any) => b.id !== btnId)
    setButtons(newBtns)
    updateNodeData({ ...data, variations, buttons: newBtns, mediaUrl })
  }

  const updateButtonTitle = (btnId: string, title: string) => {
    const newBtns = buttons.map((b: any) => b.id === btnId ? { ...b, title } : b)
    setButtons(newBtns)
    updateNodeData({ ...data, variations, buttons: newBtns, mediaUrl })
  }

  return (
    <div className="bg-white rounded-3xl border-4 border-emerald-500 shadow-2xl min-w-[340px] overflow-hidden">
      <div className="bg-emerald-500 px-5 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center">
            <Smartphone className="h-4 w-4 text-white" />
          </div>
          <div>
            <h4 className="text-white text-xs font-black uppercase tracking-widest">Mensagem Mãe</h4>
            <p className="text-emerald-100 text-[9px] uppercase font-bold">Início da Automação</p>
          </div>
        </div>
        <div className="flex gap-1.5">
           <div className="w-2 h-2 rounded-full bg-white opacity-40 animate-pulse" />
           <div className="w-2 h-2 rounded-full bg-white opacity-40 animate-pulse delay-75" />
           <div className="w-2 h-2 rounded-full bg-white opacity-40 animate-pulse delay-150" />
        </div>
      </div>

      <div className="p-5 space-y-6">
        {/* Media Section */}
        <MediaSection mediaUrl={mediaUrl} onChange={handleMediaChange} />

        {/* Variations */}
        <div className="space-y-3">
          {variations.map((v, i) => (
            <div key={i} className="space-y-1 relative group/var">
              <div className="flex items-center justify-between">
                <label className="text-[9px] font-black text-gray-400 uppercase tracking-tighter">Variação {i + 1}</label>
                {variations.length > 1 && (
                   <button onClick={() => removeVariation(i)} className="text-gray-300 hover:text-red-500 transition-colors opacity-0 group-hover/var:opacity-100">
                     <Trash2 className="h-3 w-3" />
                   </button>
                )}
              </div>
              <textarea 
                value={v}
                onChange={(e) => updateVariation(i, e.target.value)}
                className="w-full bg-gray-50 border border-transparent rounded-xl p-3 text-xs text-gray-800 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 outline-none resize-none h-20 shadow-inner"
                placeholder="Escreva uma versão da primeira mensagem..."
              />
            </div>
          ))}
        </div>

        {variations.length < 5 && (
          <button onClick={addVariation} className="w-full py-2 border-2 border-dashed border-gray-100 rounded-xl text-[10px] font-black text-gray-400 uppercase hover:border-emerald-200 hover:text-emerald-600 transition-all flex items-center justify-center gap-2">
            <PlusCircle className="h-3 w-3" /> Adicionar Variação Opcional
          </button>
        )}

        {/* Buttons Section (Newly Added to Mother Node) */}
        <div className="space-y-2 pt-2 border-t border-gray-50">
          <div className="flex items-center justify-between px-1">
             <label className="text-[9px] font-black text-gray-400 uppercase italic">Opções de Botões</label>
             {buttons.length < 3 && (
               <button onClick={addButton} className="text-[9px] font-black text-emerald-600 hover:scale-110 transition-transform">
                 + ADICIONAR
               </button>
             )}
          </div>
          
          <div className="space-y-2">
            {buttons.map((btn: any) => (
              <div key={btn.id} className="relative group/btn">
                <input 
                  value={btn.title}
                  onChange={(e) => updateButtonTitle(btn.id, e.target.value)}
                  className="w-full bg-white border border-gray-200 rounded-xl py-2 px-4 text-[11px] font-bold text-gray-700 focus:border-emerald-500 outline-none shadow-sm transition-all"
                  placeholder="Nome do botão"
                />
                <button onClick={() => removeButton(btn.id)} className="absolute right-3 top-1/2 -translate-y-1/2 opacity-0 group-hover/btn:opacity-100 text-gray-300 hover:text-red-500 p-1">
                  <X className="h-3.5 w-3.5" />
                </button>
                <Handle 
                  type="source" 
                  position={Position.Right} 
                  id={btn.id}
                  style={{ width: 14, height: 14, right: -7, border: '4px solid white', background: '#10b981', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                  className="cursor-crosshair hover:scale-125 transition-transform"
                />
              </div>
            ))}
            {buttons.length === 0 && (
               <p className="text-[9px] text-gray-300 italic text-center py-2">Sem botões (apenas texto/mídia)</p>
            )}
          </div>
        </div>
      </div>

      <Handle 
        type="source" 
        position={Position.Bottom} 
        id="base-output"
        style={{ width: 16, height: 16, border: '5px solid white', background: '#10b981', bottom: -8, boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
        className="cursor-crosshair hover:scale-125 transition-transform"
      />
    </div>
  )
}

// --- Standard Message Node ---
const MessageNode = ({ data, id }: NodeProps) => {
  const [text, setText] = useState(data.text || '')
  const [buttons, setButtons] = useState(data.buttons || [])
  const [mediaUrl, setMediaUrl] = useState(data.mediaUrl || '')

  const updateNodeData = (newData: any) => {
    data.onChange(id, newData)
  }

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value)
    updateNodeData({ ...data, text: e.target.value, buttons, mediaUrl })
  }

  const handleMediaChange = (url: string) => {
    setMediaUrl(url)
    updateNodeData({ ...data, text, buttons, mediaUrl: url })
  }

  const addButton = () => {
    if (buttons.length >= 3) return
    const newBtn = { id: Math.random().toString(36).substr(2, 5), title: 'Novo Botão' }
    const newBtns = [...buttons, newBtn]
    setButtons(newBtns)
    updateNodeData({ ...data, text, buttons: newBtns, mediaUrl })
  }

  const removeButton = (btnId: string) => {
    const newBtns = buttons.filter((b: any) => b.id !== btnId)
    setButtons(newBtns)
    updateNodeData({ ...data, text, buttons: newBtns, mediaUrl })
  }

  const updateButtonTitle = (btnId: string, title: string) => {
    const newBtns = buttons.map((b: any) => b.id === btnId ? { ...b, title } : b)
    setButtons(newBtns)
    updateNodeData({ ...data, text, buttons: newBtns, mediaUrl })
  }

  return (
    <div className="bg-white rounded-3xl border-2 border-gray-100 shadow-xl min-w-[280px] overflow-hidden group hover:border-emerald-300 transition-all">
      <Handle 
        type="target" 
        position={Position.Top} 
        style={{ width: 14, height: 14, top: -7, border: '4px solid white', background: '#cbd5e1' }}
        className="shadow-sm cursor-crosshair hover:scale-125 transition-transform" 
      />
      
      <div className="bg-gray-50 px-4 py-3 border-b border-gray-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-3.5 w-3.5 text-gray-400" />
          <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest leading-none">Mensagem de Resposta</span>
        </div>
        <button onClick={() => data.onDelete(id)} className="opacity-0 group-hover:opacity-100 p-1 text-gray-300 hover:text-red-500 transition-all">
          <Trash2 className="h-3 w-3" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Media Section */}
        <MediaSection mediaUrl={mediaUrl} onChange={handleMediaChange} />

        <textarea 
          value={text}
          onChange={handleTextChange}
          className="w-full bg-gray-50 border border-transparent rounded-xl p-3 text-xs text-gray-800 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 outline-none resize-none h-24 placeholder:text-gray-300 shadow-inner"
          placeholder="Resposta que o bot enviará..."
        />

        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
             <label className="text-[9px] font-black text-gray-400 uppercase italic">Opções de Botões</label>
             {buttons.length < 3 && (
               <button onClick={addButton} className="text-[9px] font-black text-emerald-600 hover:scale-110 transition-transform">
                 + ADICIONAR
               </button>
             )}
          </div>
          
          <div className="space-y-2">
            {buttons.map((btn: any) => (
              <div key={btn.id} className="relative group/btn">
                <input 
                  value={btn.title}
                  onChange={(e) => updateButtonTitle(btn.id, e.target.value)}
                  className="w-full bg-white border border-gray-200 rounded-xl py-2 px-3 text-[11px] font-bold text-gray-700 focus:border-emerald-500 outline-none shadow-sm transition-all"
                  placeholder="Nome do botão"
                />
                <button onClick={() => removeButton(btn.id)} className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover/btn:opacity-100 text-gray-300 hover:text-red-500 p-1">
                  <X className="h-3 w-3" />
                </button>
                <Handle 
                  type="source" 
                  position={Position.Right} 
                  id={btn.id}
                  style={{ width: 12, height: 12, right: -6, border: '3px solid white', background: '#10b981' }}
                  className="shadow-sm cursor-crosshair hover:scale-125 transition-transform"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
      
      <Handle 
        type="source" 
        position={Position.Bottom} 
        id="text-trigger" 
        style={{ width: 12, height: 12, bottom: -6, border: '3px solid white', background: '#94a3b8' }}
        className="opacity-50 cursor-crosshair hover:scale-125 transition-transform" 
        title="Gatilho de Texto" 
      />
    </div>
  )
}

const nodeTypes = {
  start: MotherNode,
  message: MessageNode
}

const edgeTypes = {
  trigger: TriggerEdge
}

// --- Main Builder Component ---
export default function FlowchartBuilder() {
  const supabase = useMemo(() => createClient(), [])
  const [flows, setFlows] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isEditorOpen, setIsEditorOpen] = useState(false)
  const [currentFlowId, setCurrentFlowId] = useState<string | null>(null)
  const [flowName, setFlowName] = useState('')
  
  const [nodes, setNodes, onNodesChange] = useNodesState([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])

  useEffect(() => {
    fetchFlows()
  }, [])

  const fetchFlows = async () => {
    const { data } = await supabase.from('message_flows').select('*').order('created_at', { ascending: false })
    if (data) setFlows(data)
    setIsLoading(false)
  }

  const onNodeDataChange = useCallback((id: string, newData: any) => {
    setNodes((nds) => nds.map((node) => (node.id === id ? { ...node, data: { ...node.data, ...newData, onChange: onNodeDataChange, onDelete: onNodeDelete } } : node)))
  }, [setNodes])

  const onNodeDelete = useCallback((id: string) => {
    if (id === 'mother') return alert("O nó inicial não pode ser removido.")
    setNodes((nds) => nds.filter((node) => node.id !== id))
    setEdges((eds) => eds.filter((edge) => edge.source !== id && edge.target !== id))
  }, [setNodes, setEdges])

  const onTriggerChange = useCallback((edgeId: string, trigger: string) => {
    setEdges((eds) => eds.map((edge) => edge.id === edgeId ? { ...edge, data: { ...edge.data, trigger } } : edge))
  }, [setEdges])

  const onConnect = useCallback((params: Connection) => {
    const id = `e-${params.source}-${params.target}-${Math.random().toString(36).substr(2, 5)}`
    
    // Auto-detect trigger from button title if source is a handle
    let initialTrigger = ''
    if (params.sourceHandle) {
      const sourceNode = nodes.find(n => n.id === params.source)
      if (sourceNode?.data.buttons) {
        const btn = sourceNode.data.buttons.find((b: any) => b.id === params.sourceHandle)
        if (btn) initialTrigger = btn.title
      }
    }

    setEdges((eds) => addEdge({ 
      ...params, 
      id,
      type: 'trigger', 
      data: { trigger: initialTrigger, onTriggerChange },
      animated: true 
    }, eds))
  }, [setEdges, nodes, onTriggerChange])

  const openEditor = (flow?: any) => {
    if (flow) {
      setCurrentFlowId(flow.id)
      setFlowName(flow.name)
      
      const savedNodes = flow.steps.nodes || []
      const savedEdges = flow.steps.edges || []

      setNodes(savedNodes.map((n: any) => ({
        ...n,
        data: { ...n.data, onChange: onNodeDataChange, onDelete: onNodeDelete }
      })))

      setEdges(savedEdges.map((e: any) => ({
        ...e,
        data: { ...e.data, onTriggerChange }
      })))
    } else {
      setCurrentFlowId(null)
      setFlowName('Novo Fluxograma Funcional')
      setNodes([
        {
          id: 'mother',
          type: 'start',
          position: { x: 250, y: 50 },
          data: { variations: [''], buttons: [], mediaUrl: '', onChange: onNodeDataChange, onDelete: onNodeDelete }
        }
      ])
      setEdges([])
    }
    setIsEditorOpen(true)
  }

  const addNewNode = () => {
    const id = Math.random().toString(36).substr(2, 9)
    setNodes((nds) => [
      ...nds,
      {
        id,
        type: 'message',
        position: { x: 400, y: 300 },
        data: { text: '', buttons: [], mediaUrl: '', onChange: onNodeDataChange, onDelete: onNodeDelete }
      }
    ])
  }

  const handleSave = async () => {
    if (!flowName.trim()) return alert("Dê um nome ao fluxograma.")
    
    const graphSteps = {
      nodes: nodes.map(n => ({ id: n.id, type: n.type, position: n.position, data: n.data })),
      edges: edges.map(e => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle, data: e.data })),
      executionMap: nodes.reduce((acc: any, node) => {
        acc[node.id] = {
          id: node.id,
          type: node.type,
          variations: node.data.variations,
          text: node.data.text,
          buttons: node.data.buttons,
          mediaUrl: node.data.mediaUrl, // New media support
          triggers: edges
            .filter(e => e.source === node.id)
            .map(e => ({
              trigger: e.data?.trigger,
              sourceHandle: e.sourceHandle,
              target: e.target
            }))
        }
        return acc
      }, {})
    }

    setIsLoading(true)
    try {
      const { error } = await supabase.from('message_flows').upsert({
        id: currentFlowId || undefined,
        name: flowName,
        steps: graphSteps
      })
      if (error) throw error
      setIsEditorOpen(false)
      fetchFlows()
    } catch (e: any) {
      alert("Erro ao salvar: " + e.message)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <DashboardLayout>
      <div className="max-w-7xl mx-auto h-full flex flex-col p-8">
        <div className="flex items-center justify-between mb-8">
           <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-emerald-100 rounded-2xl flex items-center justify-center">
                <Layout className="h-6 w-6 text-emerald-600" />
              </div>
              <div>
                <h1 className="text-3xl font-black text-gray-900 tracking-tight">Fluxogramas</h1>
                <p className="text-gray-500 text-sm font-medium">Crie automações inteligentes com gatilhos e botões.</p>
              </div>
           </div>
           <button onClick={() => openEditor()} className="bg-emerald-600 hover:bg-emerald-700 text-white px-8 py-4 rounded-2xl font-black uppercase text-xs tracking-widest shadow-xl shadow-emerald-200 flex items-center gap-2 transition-all active:scale-95">
             <Plus className="h-5 w-5" /> Criar Fluxo Funcional
           </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {flows.map(flow => (
            <div key={flow.id} className="bg-white rounded-[2.5rem] border-2 border-gray-50 p-8 shadow-sm hover:shadow-2xl hover:-translate-y-2 transition-all cursor-pointer group relative overflow-hidden" onClick={() => openEditor(flow)}>
               <div className="absolute top-0 right-0 p-6">
                 <button onClick={(e) => { e.stopPropagation(); if(confirm("Deseja realmente remover?")) supabase.from('message_flows').delete().eq('id', flow.id).then(fetchFlows) }} className="w-10 h-10 bg-gray-50 text-gray-300 hover:bg-red-50 hover:text-red-500 rounded-full flex items-center justify-center transition-all opacity-0 group-hover:opacity-100">
                   <Trash2 className="h-4 w-4" />
                 </button>
               </div>
               
               <div className="w-16 h-16 bg-gray-50 rounded-3xl flex items-center justify-center mb-6 group-hover:bg-emerald-600 transition-all">
                  <GitFork className="h-8 w-8 text-emerald-600 group-hover:text-white" />
               </div>
               
               <h3 className="text-xl font-black text-gray-900 mb-2">{flow.name}</h3>
               <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full text-[10px] font-black uppercase tracking-tighter">
                    <Play className="h-2.5 w-2.5 fill-current" /> {flow.steps.nodes?.length || 0} Nós
                  </div>
                  <div className="flex items-center gap-1.5 px-3 py-1 bg-gray-100 text-gray-500 rounded-full text-[10px] font-black uppercase tracking-tighter">
                    <History className="h-2.5 w-2.5" /> Automático
                  </div>
               </div>
            </div>
          ))}
          {isLoading && [1,2,3].map(i => <div key={i} className="animate-pulse bg-gray-50 rounded-[2.5rem] h-64" />)}
        </div>

        {/* --- FULL SCREEN VISUAL EDITOR --- */}
        {isEditorOpen && (
          <div className="fixed inset-0 z-[100] bg-white flex flex-col animate-in slide-in-from-bottom duration-500">
            {/* Nav */}
            <div className="bg-white/80 backdrop-blur-md border-b border-gray-100 px-8 py-5 flex items-center justify-between z-10">
               <div className="flex items-center gap-6">
                 <button onClick={() => setIsEditorOpen(false)} className="w-12 h-12 hover:bg-gray-100 rounded-2xl flex items-center justify-center transition-all group">
                   <X className="h-6 w-6 text-gray-400 group-hover:text-gray-900 group-hover:rotate-90 transition-all" />
                 </button>
                 <div className="flex flex-col">
                   <input 
                     value={flowName}
                     onChange={(e) => setFlowName(e.target.value)}
                     className="text-2xl font-black text-gray-900 bg-transparent border-none outline-none focus:text-emerald-600 transition-colors"
                     placeholder="Nome do Fluxo..."
                   />
                   <div className="flex items-center gap-2 text-[10px] font-black text-gray-400 uppercase tracking-widest">
                     <Settings className="h-3 w-3" /> Configurações de Automação
                   </div>
                 </div>
               </div>

               <div className="flex items-center gap-4">
                  <button onClick={addNewNode} className="flex items-center gap-3 bg-white border-2 border-gray-900 text-gray-900 px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-gray-900 hover:text-white transition-all shadow-lg active:scale-95">
                    <Plus className="h-4 w-4" /> Nova Mensagem
                  </button>
                  <button onClick={handleSave} className="flex items-center gap-3 bg-emerald-600 text-white px-8 py-4 rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-emerald-700 transition-all shadow-2xl shadow-emerald-200 active:scale-95">
                    <Save className="h-4 w-4" /> Salvar Automação
                  </button>
               </div>
            </div>

            {/* Canvas */}
            <div className="flex-1 relative bg-gray-50">
               <ReactFlow
                 nodes={nodes}
                 edges={edges}
                 onNodesChange={onNodesChange}
                 onEdgesChange={onEdgesChange}
                 onConnect={onConnect}
                 nodeTypes={nodeTypes}
                 edgeTypes={edgeTypes}
                 fitView
                 defaultEdgeOptions={{ type: 'trigger' }}
               >
                 <Background color="#10b981" variant={BackgroundVariant.Dots} gap={30} size={1.5} style={{ opacity: 0.15 }} />
                 <Controls position="bottom-right" className="!bg-white !border-gray-200 !shadow-2xl !rounded-2xl overflow-hidden" />
                 
                 <Panel position="top-right" className="bg-white/90 backdrop-blur-md p-4 rounded-3xl border border-gray-100 shadow-2xl max-w-xs space-y-3">
                    <h5 className="text-[11px] font-black text-gray-900 uppercase tracking-widest flex items-center gap-2">
                       <HelpCircle className="h-4 w-4 text-emerald-500" /> Como Funciona?
                    </h5>
                    <p className="text-[10px] text-gray-500 font-medium leading-relaxed">
                       1. Mensagem **Mãe** é o início.<br/>
                       2. Crie **Botões** ou Gatilhos de Texto.<br/>
                       3. **Ligue as bolinhas** (Handles) para definir a resposta.<br/>
                       4. Clique no **balão da linha** para editar o gatilho.
                    </p>
                 </Panel>
               </ReactFlow>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
