'use client'

import { useState, useEffect } from 'react'
import DashboardLayout from '@/components/DashboardLayout'
import { History, Clock, CheckCircle, AlertCircle, Trash2, BarChart3, Calendar, MessageSquare, Smartphone, XCircle } from 'lucide-react'
import { createClient } from '@/utils/supabase'

interface CampaignRecord {
  id: string
  date: string
  totalContacts: number
  sent: number
  failed: number
  messagePreview: string
  instanceNames: string[]
  durationSeconds: number
}

const CAMPAIGNS_STORAGE_KEY = 'wa-labs-campaign-history'

function loadCampaignHistory(): CampaignRecord[] {
  if (typeof window === 'undefined') return []
  try {
    const data = localStorage.getItem(CAMPAIGNS_STORAGE_KEY)
    return data ? JSON.parse(data) : []
  } catch {
    return []
  }
}

function saveCampaignHistory(campaigns: CampaignRecord[]) {
  localStorage.setItem(CAMPAIGNS_STORAGE_KEY, JSON.stringify(campaigns))
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  if (mins < 60) return `${mins}m ${secs}s`
  const hours = Math.floor(mins / 60)
  return `${hours}h ${mins % 60}m`
}

export default function RelatoriosPage() {
  const [history, setHistory] = useState<CampaignRecord[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchHistory = async () => {
      setLoading(true)
      const supabase = createClient()
      
      // 1. Busca do Supabase
      const { data, error } = await supabase
        .from('campaigns')
        .select('*')
        .order('created_at', { ascending: false })

      if (!error && data) {
        const dbHistory: CampaignRecord[] = data.map((item: any) => ({
          id: item.id,
          date: item.created_at,
          totalContacts: item.total_contacts,
          sent: item.sent,
          failed: item.failed,
          messagePreview: item.message_preview || 'Campanha realizada',
          instanceNames: item.instance_names || ['Desconhecido'],
          durationSeconds: item.duration_seconds || 0
        }))
        setHistory(dbHistory)
      } else {
        // Fallback para localStorage se der erro ou estiver vazio
        setHistory(loadCampaignHistory())
      }
      setLoading(false)
    }

    fetchHistory()
  }, [])

  const handleClearHistory = async () => {
    if (confirm('Deseja realmente excluir todo o histórico de campanhas do servidor?')) {
      const supabase = createClient()
      const { error } = await supabase.from('campaigns').delete().neq('id', '00000000-0000-0000-0000-000000000000') // Deleta tudo
      if (!error) {
        setHistory([])
        saveCampaignHistory([])
      } else {
        alert('Erro ao excluir histórico do servidor.')
      }
    }
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-gray-900">Relatórios</h1>
            <p className="text-gray-500 text-xs mt-0.5">Histórico e performance das suas campanhas.</p>
          </div>
          {history.length > 0 && (
            <button 
              onClick={handleClearHistory}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors border border-transparent hover:border-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpar Tudo
            </button>
          )}
        </header>

        {history.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-16 text-center shadow-sm">
            <div className="w-12 h-12 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4 border border-gray-100">
              <History className="h-6 w-6 text-gray-300" />
            </div>
            <h3 className="text-base font-semibold text-gray-900">Nenhum registro encontrado</h3>
            <p className="text-gray-500 mt-1 max-w-xs mx-auto text-xs">As campanhas que você realizar aparecerão detalhadas aqui.</p>
            <a href="/disparos" className="text-emerald-600 text-xs font-semibold mt-6 inline-block hover:underline">
              Iniciar minha primeira campanha →
            </a>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total Campanhas', val: history.length, icon: Calendar, color: 'text-gray-900' },
                { label: 'Enviadas', val: history.reduce((acc, c) => acc + c.sent, 0), icon: CheckCircle, color: 'text-emerald-600' },
                { label: 'Erros', val: history.reduce((acc, c) => acc + c.failed, 0), icon: AlertCircle, color: 'text-red-500' },
                { 
                  label: 'Taxa de Sucesso', 
                  val: (() => {
                    const total = history.reduce((a, b) => a + b.sent + b.failed, 0)
                    const sent = history.reduce((a, b) => a + b.sent, 0)
                    return total > 0 ? Math.round((sent / total) * 100) : 0
                  })() + '%',
                  icon: BarChart3,
                  color: 'text-blue-600'
                }
              ].map(stat => (
                <div key={stat.label} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                  <div className="flex items-center gap-2 mb-2">
                    <stat.icon className="h-3.5 w-3.5 text-gray-400" />
                    <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">{stat.label}</p>
                  </div>
                  <p className={`text-xl font-bold ${stat.color}`}>{stat.val.toLocaleString()}</p>
                </div>
              ))}
            </div>

            <div className="space-y-3">
              {history.map((item) => {
                const total = item.sent + item.failed
                const successRate = total > 0 ? Math.round((item.sent / total) * 100) : 0
                const date = new Date(item.date)
                
                return (
                  <div key={item.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm hover:border-emerald-200 transition-all group">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="flex items-start gap-4 flex-1 min-w-0">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 border ${
                          item.failed === 0 ? "bg-emerald-50 border-emerald-100 text-emerald-600" : "bg-amber-50 border-amber-100 text-amber-600"
                        }`}>
                          {item.failed === 0 ? <CheckCircle className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-semibold text-gray-900 text-sm">{item.totalContacts} Destinatários</p>
                            <span className="text-[10px] text-gray-400 font-medium flex items-center gap-1 bg-gray-50 px-1.5 py-0.5 rounded">
                              <Clock className="h-3 w-3" /> {date.toLocaleDateString('pt-BR')} às {date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          
                          <div className="flex items-center gap-2 mt-1.5 overflow-hidden">
                            <MessageSquare className="h-3 w-3 text-gray-300 flex-shrink-0" />
                            <p className="text-gray-500 text-[11px] truncate italic">"{item.messagePreview}..."</p>
                          </div>

                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {item.instanceNames.map(name => (
                              <span key={name} className="text-[9px] font-bold text-gray-500 bg-gray-50 px-1.5 py-0.5 rounded border border-gray-100 flex items-center gap-1">
                                <Smartphone className="h-2.5 w-2.5" /> {name}
                              </span>
                            ))}
                            <span className="text-[9px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100">
                              ⏱ {formatDuration(item.durationSeconds)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-6 sm:gap-10 border-t lg:border-t-0 pt-4 lg:pt-0 border-gray-50">
                        <div className="text-center">
                          <p className="text-base font-bold text-emerald-600">{item.sent}</p>
                          <p className="text-[9px] text-gray-400 font-bold uppercase tracking-widest">Sucesso</p>
                        </div>
                        <div className="text-center">
                          <p className="text-base font-bold text-red-400">{item.failed}</p>
                          <p className="text-[9px] text-gray-400 font-bold uppercase tracking-widest">Falha</p>
                        </div>
                        <div className="w-20 hidden sm:block">
                          <div className="text-right mb-1">
                            <span className={`text-[10px] font-black ${successRate > 90 ? 'text-emerald-600' : 'text-amber-600'}`}>
                              {successRate}%
                            </span>
                          </div>
                          <div className="w-full h-1 bg-gray-100 rounded-full overflow-hidden flex">
                            <div className="bg-emerald-500 h-full" style={{ width: `${successRate}%` }} />
                            <div className="bg-red-400 h-full" style={{ width: `${100 - successRate}%` }} />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  )
}
