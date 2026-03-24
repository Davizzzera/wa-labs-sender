'use client'

import { useState, useEffect, useMemo } from 'react'
import DashboardLayout from '@/components/DashboardLayout'
import { createClient } from '@/utils/supabase'
import { Plus, Smartphone, CheckCircle2, Loader2, QrCode as QrIcon, Trash2, RefreshCw } from 'lucide-react'
import Image from 'next/image'
import { io } from 'socket.io-client'
import axios from 'axios'
import QRCode from 'qrcode'

interface Instance {
  id: string
  name: string
  status: 'CONNECTED' | 'DISCONNECTED' | 'CONNECTING'
  number?: string
}

const WA_SERVER_URL = 'http://localhost:3001'

export default function ConexoesPage() {
  const supabase = createClient()
  const [instances, setInstances] = useState<Instance[]>([])
  const [showAddModal, setShowAddModal] = useState(false)
  const [newInstanceName, setNewInstanceName] = useState('')
  const [loading, setLoading] = useState(false)
  const [qrCodeData, setQrCodeData] = useState<string | null>(null)
  const [qrImageUrl, setQrImageUrl] = useState<string | null>(null)
  const [activeInstance, setActiveInstance] = useState<string | null>(null)

  const fetchInstances = async () => {
    try {
      const { data, error } = await supabase.from('instances').select('*')
      if (error) throw error
      if (data) setInstances(data)
    } catch (err) {
      console.error('Error fetching instances:', err)
    }
  }

  useEffect(() => {
    fetchInstances()
    
    // Listen for realtime updates
    const channel = supabase.channel('instances-conexoes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'instances' }, () => {
        fetchInstances()
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [])

  useEffect(() => {
    const socket = io(WA_SERVER_URL)

    if (activeInstance) {
      socket.on(`qr-${activeInstance}`, async (qr) => {
        setQrCodeData(qr)
        const url = await QRCode.toDataURL(qr)
        setQrImageUrl(url)
      })

      socket.on(`status-${activeInstance}`, (status) => {
        setInstances(prev => prev.map(inst => 
          inst.id === activeInstance ? { ...inst, status } : inst
        ))
        if (status === 'CONNECTED') {
          setQrImageUrl(null)
          setQrCodeData(null)
        }
      })
    }

    return () => {
      socket.disconnect()
    }
  }, [activeInstance])

  const handleCreateInstance = async () => {
    if (!newInstanceName) return
    setLoading(true)
    
    try {
      const id = Math.random().toString(36).substr(2, 9)
      await axios.post(`${WA_SERVER_URL}/instance/create`, { id, name: newInstanceName })
      
      setInstances([...instances, { id, name: newInstanceName, status: 'CONNECTING' }])
      setActiveInstance(id)
      setLoading(false)
      setShowAddModal(false)
    } catch (error) {
      console.error('Error creating instance:', error)
      setLoading(false)
    }
  }

  const handleDeleteInstance = async (id: string) => {
    if (!confirm('Tem certeza que deseja excluir esta instância?')) return
    
    try {
      await axios.delete(`${WA_SERVER_URL}/instance/${id}`)
      setInstances(prev => prev.filter(i => i.id !== id))
      if (activeInstance === id) {
        setQrImageUrl(null)
        setActiveInstance(null)
      }
    } catch (error) {
      console.error('Error deleting instance:', error)
      alert('Erro ao excluir instância.')
    }
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">Conexões</h1>
            <p className="text-gray-500 text-sm mt-1">Gerencie seus números de WhatsApp conectados.</p>
          </div>
          <button 
            onClick={() => setShowAddModal(true)}
            className="btn-primary px-4 py-2.5 text-sm gap-2"
          >
            <Plus className="h-4 w-4" />
            Nova Conexão
          </button>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Instances List */}
          <div className="space-y-3">
            {instances.length === 0 ? (
              <div className="bg-white rounded-xl border-2 border-dashed border-gray-200 p-12 text-center">
                <Smartphone className="h-10 w-10 text-gray-300 mx-auto mb-3" />
                <p className="text-gray-500 text-sm">Nenhuma conexão configurada.</p>
              </div>
            ) : (
              instances.map((instance) => (
                <div key={instance.id} className="bg-white rounded-xl border border-gray-200 p-4 flex items-center justify-between group">
                  <div className="flex items-center gap-4">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                      instance.status === 'CONNECTED' ? 'bg-emerald-50' : 'bg-gray-50'
                    }`}>
                      <Smartphone className={`h-5 w-5 ${instance.status === 'CONNECTED' ? 'text-emerald-600' : 'text-gray-400'}`} />
                    </div>
                    <div>
                      <h3 className="font-medium text-gray-900">{instance.name}</h3>
                      <div className="mt-1">
                        {instance.status === 'CONNECTED' ? (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-medium">
                            <CheckCircle2 className="h-3 w-3" /> Online
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full font-medium">
                            <Loader2 className="h-3 w-3 animate-spin" /> {instance.status === 'CONNECTING' ? 'QR Code' : 'Desconectado'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {instance.status !== 'CONNECTED' && (
                      <button 
                        onClick={() => setActiveInstance(instance.id)}
                        className="p-2 hover:bg-gray-50 rounded-lg text-gray-400 hover:text-gray-600 transition-colors"
                        title="Ver QR Code"
                      >
                        <QrIcon className="h-4 w-4" />
                      </button>
                    )}
                    <button 
                      onClick={() => handleDeleteInstance(instance.id)}
                      className="p-2 hover:bg-red-50 rounded-lg text-gray-400 hover:text-red-500 transition-colors"
                      title="Excluir"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* QR Code Viewer */}
          <div className="bg-white rounded-xl border border-gray-200 flex flex-col items-center justify-center p-8 min-h-[400px]">
            {qrImageUrl ? (
              <div className="space-y-5 text-center">
                <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 inline-block">
                  <Image src={qrImageUrl} alt="WhatsApp QR Code" width={240} height={240} className="rounded-lg" />
                </div>
                <div className="max-w-xs mx-auto">
                  <h3 className="font-semibold text-gray-900">Vincule sua conta</h3>
                  <p className="text-gray-500 mt-2 text-sm leading-relaxed">
                    1. Abra o WhatsApp no celular<br />
                    2. Vá em <span className="font-medium text-gray-700">Configurações</span> ou <span className="font-medium text-gray-700">Menu</span><br />
                    3. Selecione <span className="text-emerald-600 font-medium">Aparelhos Conectados</span><br />
                    4. Aponte para a tela
                  </p>
                </div>
              </div>
            ) : activeInstance && instances.find(i => i.id === activeInstance)?.status === 'CONNECTED' ? (
              <div className="text-center">
                <div className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 className="h-8 w-8 text-emerald-600" />
                </div>
                <h3 className="font-semibold text-gray-900 text-lg">Conectado!</h3>
                <p className="text-gray-500 mt-1 text-sm">Este número está pronto para disparar.</p>
              </div>
            ) : (
              <div className="text-center">
                <div className="w-14 h-14 bg-gray-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <QrIcon className="h-7 w-7 text-gray-300" />
                </div>
                <p className="text-gray-400 text-sm font-medium">Aguardando seleção</p>
                <p className="text-gray-400 text-xs mt-1 max-w-xs">Escolha uma instância ao lado para gerar o QR Code.</p>
              </div>
            )}
          </div>
        </div>

        {/* Add Instance Modal */}
        {showAddModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="bg-white w-full max-w-md rounded-xl p-6 shadow-xl border border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900 mb-1">Nova Conexão</h2>
              <p className="text-gray-500 text-sm mb-6">Adicione um novo número para disparos.</p>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">Nome da Instância</label>
                  <input
                    type="text"
                    placeholder="Ex: WhatsApp Comercial #01"
                    className="w-full bg-white border border-gray-200 rounded-lg py-2.5 px-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all placeholder:text-gray-400"
                    value={newInstanceName}
                    onChange={(e) => setNewInstanceName(e.target.value)}
                    autoFocus
                  />
                </div>

                <div className="flex gap-3 pt-2">
                  <button 
                    onClick={() => setShowAddModal(false)}
                    className="flex-1 py-2.5 rounded-lg border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button 
                    onClick={handleCreateInstance}
                    disabled={loading || !newInstanceName}
                    className="flex-1 btn-primary py-2.5 text-sm gap-2"
                  >
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Criar"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
