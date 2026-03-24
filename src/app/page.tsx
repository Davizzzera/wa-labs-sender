'use client'

import { useState, useEffect } from 'react'
import DashboardLayout from '@/components/DashboardLayout'
import { Plus, Smartphone, Send, BarChart3, MessageSquare, CheckCircle, AlertCircle, TrendingUp, Calendar, Zap } from 'lucide-react'
import { createClient } from '@/utils/supabase'
import Link from 'next/link'

export default function Home() {
  const [stats, setStats] = useState({
    activeInstances: 0,
    disconnectedInstances: 0,
    messagesSentToday: 0,
    messagesSentTotal: 0,
    campaignsToday: 0,
    campaignsMonth: 0,
    positiveReturns: 0
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchStats = async () => {
      setLoading(true)
      const supabase = createClient()
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const isoToday = today.toISOString()
      
      const firstOfMonth = new Date()
      firstOfMonth.setDate(1)
      firstOfMonth.setHours(0, 0, 0, 0)
      const isoFirstOfMonth = firstOfMonth.toISOString()

      try {
        // 1. Instâncias
        const { count: activeCount } = await supabase.from('instances').select('id', { count: 'exact', head: true }).eq('status', 'CONNECTED')
        const { count: discoCount } = await supabase.from('instances').select('id', { count: 'exact', head: true }).neq('status', 'CONNECTED')

        // 2. Mensagens Total e Hoje
        const { count: msgTotal } = await supabase.from('messages').select('id', { count: 'exact', head: true }).eq('from_me', true)
        const { count: msgToday } = await supabase.from('messages').select('id', { count: 'exact', head: true }).eq('from_me', true).gte('created_at', isoToday)

        // 3. Campanhas Mês e Hoje
        const { count: campMonth } = await supabase.from('campaigns').select('id', { count: 'exact', head: true }).gte('created_at', isoFirstOfMonth)
        const { count: campToday } = await supabase.from('campaigns').select('id', { count: 'exact', head: true }).gte('created_at', isoToday)

        // 4. Prospecção Positiva (Keywords no body)
        const { count: posCount } = await supabase.from('messages')
          .select('id', { count: 'exact', head: true })
          .eq('from_me', false)
          .or('body.ilike.%sim%,body.ilike.%favor%,body.ilike.%passar%,body.ilike.%quero%,body.ilike.%tenho interesse%')

        setStats({
          activeInstances: activeCount || 0,
          disconnectedInstances: discoCount || 0,
          messagesSentToday: msgToday || 0,
          messagesSentTotal: msgTotal || 0,
          campaignsToday: campToday || 0,
          campaignsMonth: campMonth || 0,
          positiveReturns: posCount || 0
        })
      } catch (e) {
        console.error('Erro ao buscar estatísticas:', e)
      } finally {
        setLoading(false)
      }
    }

    fetchStats()
  }, [])

  return (
    <DashboardLayout>
      <div className="space-y-10 animate-in fade-in duration-700">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Dashboard</h1>
            <p className="text-gray-500 mt-1 font-medium">Benvindo de volta! Aqui está uma visão geral do seu ecossistema.</p>
          </div>
          <div className="flex gap-2">
             <Link href="/disparos" className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-sm font-bold transition-all shadow-lg shadow-emerald-200">
              <Zap className="h-4 w-4" /> Novo Disparo
             </Link>
          </div>
        </header>

        {/* Bento Grid Principal */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          
          {/* Card: Instâncias Conectadas */}
          <div className="group bg-white rounded-3xl border border-gray-100 p-6 shadow-sm hover:shadow-xl hover:scale-[1.02] transition-all duration-300">
            <div className="flex items-center justify-between mb-6">
              <div className="w-12 h-12 bg-emerald-50 rounded-2xl flex items-center justify-center group-hover:bg-emerald-500 group-hover:text-white transition-all">
                <Smartphone className="h-6 w-6 text-emerald-600 group-hover:text-white" />
              </div>
              <span className="flex items-center gap-1.5 bg-emerald-50 text-emerald-700 px-3 py-1 rounded-full text-[10px] font-black uppercase">
                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" /> Online
              </span>
            </div>
            <div>
              <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-1">Instâncias Ativas</p>
              <h3 className="text-4xl font-bold text-gray-900 tracking-tight">
                {loading ? <span className="animate-pulse">...</span> : stats.activeInstances}
              </h3>
            </div>
          </div>

          {/* Card: Instâncias Desconectadas */}
          <div className="group bg-white rounded-3xl border border-gray-100 p-6 shadow-sm hover:shadow-xl hover:scale-[1.02] transition-all duration-300">
            <div className="flex items-center justify-between mb-6">
              <div className="w-12 h-12 bg-rose-50 rounded-2xl flex items-center justify-center group-hover:bg-rose-500 group-hover:text-white transition-all">
                <AlertCircle className="h-6 w-6 text-rose-600 group-hover:text-white" />
              </div>
              {stats.disconnectedInstances > 0 && (
                <span className="flex items-center gap-1.5 bg-rose-50 text-rose-700 px-3 py-1 rounded-full text-[10px] font-black uppercase">
                   Atenção
                </span>
              )}
            </div>
            <div>
              <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-1">Desconectadas</p>
              <h3 className="text-4xl font-bold text-gray-900 tracking-tight">
                {loading ? <span className="animate-pulse">...</span> : stats.disconnectedInstances}
              </h3>
            </div>
          </div>

          {/* Card: Mensagens Enviadas (Hoje / Total) */}
          <div className="group bg-white rounded-3xl border border-gray-100 p-6 shadow-sm hover:shadow-xl hover:scale-[1.02] transition-all duration-300 md:col-span-1 lg:col-span-1">
            <div className="flex items-center justify-between mb-6">
              <div className="w-12 h-12 bg-indigo-50 rounded-2xl flex items-center justify-center group-hover:bg-indigo-500 group-hover:text-white transition-all">
                <Send className="h-6 w-6 text-indigo-600 group-hover:text-white" />
              </div>
              <TrendingUp className="h-4 w-4 text-emerald-500" />
            </div>
            <div>
              <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-1">Envios (Hoje)</p>
              <div className="flex items-baseline gap-2">
                <h3 className="text-4xl font-bold text-gray-900 tracking-tight">
                  {loading ? <span className="animate-pulse">...</span> : stats.messagesSentToday.toLocaleString()}
                </h3>
                <span className="text-[10px] font-bold text-gray-400">Total: {stats.messagesSentTotal.toLocaleString()}</span>
              </div>
            </div>
          </div>

          {/* Card: Campanhas (Hoje / Mes) */}
          <div className="group bg-white rounded-3xl border border-gray-100 p-6 shadow-sm hover:shadow-xl hover:scale-[1.02] transition-all duration-300">
            <div className="flex items-center justify-between mb-6">
              <div className="w-12 h-12 bg-amber-50 rounded-2xl flex items-center justify-center group-hover:bg-amber-500 group-hover:text-white transition-all">
                <Calendar className="h-6 w-6 text-amber-600 group-hover:text-white" />
              </div>
              <BarChart3 className="h-4 w-4 text-amber-500" />
            </div>
            <div>
              <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-1">Campanhas (Hoje)</p>
              <div className="flex items-baseline gap-2">
                <h3 className="text-4xl font-bold text-gray-900 tracking-tight">
                  {loading ? <span className="animate-pulse">...</span> : stats.campaignsToday}
                </h3>
                <span className="text-[10px] font-bold text-gray-400">No Mês: {stats.campaignsMonth}</span>
              </div>
            </div>
          </div>

        </div>

        {/* Linha 2 de Cards Bento */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* Card Grande: Lead Acquisition / Positive Returns */}
          <div className="lg:col-span-2 relative overflow-hidden group bg-gradient-to-br from-emerald-600 to-emerald-700 rounded-[2.5rem] p-10 text-white shadow-2xl shadow-emerald-200 flex flex-col justify-between min-h-[320px]">
            <div className="relative z-10 flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Prospecção de Alta Performance</h2>
                <p className="text-emerald-100/80 text-sm mt-1">Sua máquina de vendas está gerando resultados!</p>
              </div>
              <div className="w-14 h-14 bg-white/10 backdrop-blur-md rounded-2xl flex items-center justify-center border border-white/20">
                <CheckCircle className="h-7 w-7 text-white" />
              </div>
            </div>

            <div className="relative z-10 grid grid-cols-2 gap-8 mt-12">
               <div>
                  <p className="text-[11px] font-black text-emerald-200 uppercase tracking-widest mb-2">Retornos Positivos</p>
                  <div className="flex items-center gap-4">
                    <h4 className="text-6xl font-black">{loading ? '...' : stats.positiveReturns}</h4>
                    <span className="bg-white/20 px-3 py-1 rounded-full text-[10px] font-bold">+12% vs ontem</span>
                  </div>
               </div>
               <div className="flex flex-col justify-end">
                  <p className="text-[11px] text-emerald-100/60 leading-relaxed max-w-[200px]">
                    Basado em palavras-chave como "SIM", "Pode passar", "Quero", e etc.
                  </p>
               </div>
            </div>

            {/* Pattern Decorativo */}
            <div className="absolute -bottom-10 -right-10 opacity-10">
               <TrendingUp className="w-64 h-64" />
            </div>
          </div>

          {/* Card: Quick Actions / CTA */}
          <div className="bg-white rounded-[2.5rem] border border-gray-100 p-8 flex flex-col items-center justify-center text-center shadow-lg hover:border-emerald-100 transition-all group">
            <div className="w-16 h-16 bg-gray-50 rounded-3xl flex items-center justify-center mb-6 border border-gray-100 group-hover:scale-110 transition-transform group-hover:bg-emerald-50">
              <Plus className="h-8 w-8 text-gray-400 group-hover:text-emerald-600" />
            </div>
            <h3 className="text-xl font-bold text-gray-900 leading-tight">Escalar Operação</h3>
            <p className="text-gray-500 text-xs mt-3 max-w-[200px] leading-relaxed">
              Adicione mais números para aumentar sua taxa de entrega e ROI.
            </p>
            <Link href="/conexoes" className="mt-8 bg-gray-900 text-white w-full py-4 rounded-3xl text-xs font-black uppercase tracking-widest hover:bg-emerald-600 transition-all shadow-xl shadow-gray-200">
              Conectar Novo Número
            </Link>
          </div>

        </div>
      </div>
    </DashboardLayout>
  )
}
