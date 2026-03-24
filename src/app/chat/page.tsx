'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import DashboardLayout from '@/components/DashboardLayout'
import { Search, Send, User, Check, CheckCheck, Phone, Info, MoreVertical, Paperclip, Smile, MessageSquare, Filter, WifiOff, RefreshCw, AlertCircle } from 'lucide-react'
import { createClient } from '@/utils/supabase'
import axios from 'axios'
import { io, Socket } from 'socket.io-client'

interface Message {
  id: string
  body: string
  from_me: boolean
  timestamp: string
  status: 'SENT' | 'DELIVERED' | 'READ'
  media_url?: string
  media_type?: string
}

interface Chat {
  id: string
  remote_id: string
  name: string
  profile_picture_url?: string
  last_message: string
  last_message_at: string
  instance_id: string
  instance_name?: string
  instance_status?: string
  media_type?: string
}

interface Instance {
  id: string
  name: string
  status: string
  number?: string
}

const WA_SERVER_URL = 'http://localhost:3001'

export default function ChatPage() {
  const supabase = createClient()
  const [instances, setInstances] = useState<Instance[]>([])
  const [selectedInstanceIds, setSelectedInstanceIds] = useState<string[]>([])
  const [chats, setChats] = useState<Chat[]>([])
  const [selectedChat, setSelectedChat] = useState<Chat | null>(null)
  const selectedChatRef = useRef<Chat | null>(null)
  
  // Keep ref sync with state
  useEffect(() => {
    selectedChatRef.current = selectedChat
  }, [selectedChat])
  const [messages, setMessages] = useState<Message[]>([])
  const [inputText, setInputText] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showNewChatModal, setShowNewChatModal] = useState(false)
  const [newChatNumber, setNewChatNumber] = useState('')
  const [newChatInstanceId, setNewChatInstanceId] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // Fetch Instances
  const fetchInstances = async () => {
    try {
      const { data, error: sbError } = await supabase.from('instances').select('*')
      if (sbError) throw sbError
      if (data) {
        setInstances(data)
        // Auto-select all if none selected yet
        if (selectedInstanceIds.length === 0 && data.length > 0) {
          const ids = data.map((i: any) => i.id)
          setSelectedInstanceIds(ids)
          setNewChatInstanceId(ids[0]) // Default for new chat
        }
      }
    } catch (err: any) {
      console.error('Error fetching instances:', err)
      setError(`Erro: ${err.message || 'Verifique o Supabase.'}`)
    }
  }

  // Fetch Chats (Contacts)
  const fetchChats = async () => {
    if (selectedInstanceIds.length === 0) {
      setChats([])
      setLoading(false)
      return
    }

    try {
      const { data, error: sbError } = await supabase
        .from('contacts')
        .select(`
          *,
          instances:instance_id (id, name, status)
        `)
        .not('remote_id', 'ilike', '%@g.us')
        .not('remote_id', 'ilike', '%@lid')
        .not('remote_id', 'ilike', '120363%')
        .in('instance_id', selectedInstanceIds)
        .order('last_message_at', { ascending: false })

      if (sbError) throw sbError
      if (data) {
        const mappedChats = data.map((c: any) => {
          // Supabase sometimes returns joins as an object or as a single-element array
          const inst = Array.isArray(c.instances) ? c.instances[0] : c.instances
          const instName = inst?.name || (inst?.number ? `Linha ${inst.number}` : `WhatsApp ${c.instance_id.slice(0, 4)}`)
          return {
            ...c,
            instance_name: instName,
            instance_status: (inst?.status || 'DISCONNECTED').toUpperCase()
          }
        })
        setChats(mappedChats)
        
        // Update selected chat only if critical data changed
        const currentSelected = selectedChatRef.current
        if (currentSelected) {
          const updated = mappedChats.find((c: Chat) => c.id === currentSelected.id)
          if (updated && (updated.last_message_at !== currentSelected.last_message_at || updated.name !== currentSelected.name)) {
            setSelectedChat(updated)
          }
        }
      }
    } catch (err: any) {
      console.error('Error fetching chats:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchInstances()
    const channel = supabase.channel('instances-status')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'instances' }, () => fetchInstances())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  useEffect(() => {
    if (instances.length > 0) {
      const sockets: { instId: string, socket: Socket }[] = instances.map(inst => {
        const socket = io(WA_SERVER_URL)
        socket.on(`new_message-${inst.id}`, (msg: any) => {
          console.log(`[Socket] New message for instance ${inst.id}:`, msg)
          // Fetch chats to update the sidebar and current chat
          fetchChats()
          
          // If the message belongs to the selected chat, we could optimize by local state update
          // but fetchChats + fetchMessages is safer for consistency
          const currentSelected = selectedChatRef.current
          if (currentSelected && msg.contact_id === currentSelected.id) {
            fetchMessages(currentSelected.id)
          }
        })
        return { instId: inst.id, socket }
      })

      return () => {
        sockets.forEach(s => s.socket.disconnect())
      }
    }
  }, [instances.length]) // Only run when instances are loaded

  useEffect(() => {
    fetchChats()
    const channel = supabase.channel('chat-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contacts' }, () => fetchChats())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [selectedInstanceIds])

  const fetchMessages = async (chatIdToFetch?: string) => {
    const targetChatId = chatIdToFetch || selectedChat?.id
    if (!targetChatId) {
      setMessages([])
      return
    }
    try {
      const { data } = await supabase
        .from('messages')
        .select('*')
        .eq('contact_id', targetChatId)
        .order('timestamp', { ascending: true })
      if (data) setMessages(data)
    } catch (err) {
      console.error('Error fetching messages:', err)
    }
  }

  useEffect(() => {
    fetchMessages()

    // Polling Fallback (every 10 seconds)
    const pollInterval = setInterval(() => fetchMessages(), 10000)

    if (selectedChat) {
      console.log(`Subscribing to messages for contact: ${selectedChat.id}`)
      const channel = supabase.channel(`msgs-${selectedChat.id}`)
        .on('postgres_changes', { 
          event: '*', // Listen to all events (INSERT and UPDATE)
          schema: 'public', 
          table: 'messages',
          filter: `contact_id=eq.${selectedChat.id}` // Filter for the current chat
        }, (payload: any) => {
          console.log('[Realtime] Message event:', payload)
          const newMsg = payload.new as Message
          // Only add if it's an INSERT or if it's an UPDATE and the message isn't already there (e.g., status update)
          if (payload.eventType === 'INSERT') {
            setMessages(prev => {
              if (prev.find(m => m.id === newMsg.id)) return prev
              return [...prev, newMsg]
            })
          } else if (payload.eventType === 'UPDATE') {
            setMessages(prev => prev.map(m => m.id === newMsg.id ? newMsg : m))
          }
          fetchChats() // Update chat list for last message/timestamp
        })
        .subscribe((status: string) => {
          console.log(`Subscription status for ${selectedChat.id}:`, status)
        })
      
      return () => { 
        supabase.removeChannel(channel)
        clearInterval(pollInterval)
      }
    }
    return () => clearInterval(pollInterval)
  }, [selectedChat?.id])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSendMessage = async (mediaData?: { url: string, type: string }) => {
    if ((!inputText && !mediaData) || !selectedChat) return
    const text = inputText
    const tempId = `temp-${Date.now()}`
    
    // OPTIMISTIC UPDATE
    const newMessage: Message = {
      id: tempId,
      body: text,
      from_me: true,
      timestamp: new Date().toISOString(),
      status: 'SENT',
      media_url: mediaData?.url,
      media_type: mediaData?.type
    }
    setMessages(prev => [...prev, newMessage])
    setInputText('')

    try {
      const response = await axios.post(`${WA_SERVER_URL}/message/send`, {
        id: selectedChat.instance_id,
        number: selectedChat.remote_id,
        message: text,
        media_url: mediaData?.url,
        media_type: mediaData?.type
      })
      
      // Replace temporary message with actual one if ID changed, or just let Realtime handle it
      if (response.data.success && response.data.result.key.id) {
         setMessages(prev => prev.map(m => m.id === tempId ? { ...m, id: response.data.result.key.id } : m))
      }
    } catch (error: any) {
      console.error('Error sending message:', error)
      const errorMsg = error.response?.data?.error || error.message || 'Erro desconhecido'
      
      // Remove optimistic message ONLY if it was our temp message (prevent accidental deletion of real ones)
      setMessages(prev => prev.filter(m => m.id !== tempId))
      
      if (errorMsg.includes('not found') || errorMsg.includes('connected')) {
        alert('Erro: WhatsApp desconectado ou instância não encontrada.')
      } else if (errorMsg.includes('timeout')) {
        alert('Erro: Tempo esgotado ao enviar o arquivo. Ele pode ser muito grande.')
      } else {
        alert(`Erro ao enviar: ${errorMsg}`)
      }
    }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !selectedChat) return

    try {
      setLoading(true)
      const fileName = `${selectedChat.instance_id}/${Date.now()}_${file.name}`
      const { data, error } = await supabase.storage
        .from('chat-media')
        .upload(fileName, file)

      if (error) throw error

      const { data: { publicUrl } } = supabase.storage
        .from('chat-media')
        .getPublicUrl(fileName)

      let type = 'document'
      if (file.type.startsWith('image/')) type = 'image'
      if (file.type.startsWith('audio/')) type = 'audio'
      if (file.type.startsWith('video/')) type = 'video'

      await handleSendMessage({ url: publicUrl, type })
    } catch (err) {
      console.error('Error uploading file:', err)
      alert('Erro ao enviar arquivo.')
    } finally {
      setLoading(false)
    }
  }

  const toggleInstanceFilter = (id: string) => {
    setSelectedInstanceIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    )
  }

  const handleNewChat = async () => {
    if (!newChatNumber || !newChatInstanceId) return
    let cleanNumber = newChatNumber.replace(/\D/g, '')
    // WhatsApp format: number@s.whatsapp.net
    const jid = cleanNumber.includes('@') ? cleanNumber : `${cleanNumber}@s.whatsapp.net`

    try {
      setLoading(true)
      // Check if exists
      const { data: existing, error: findError } = await supabase
        .from('contacts')
        .select('*')
        .match({ instance_id: newChatInstanceId, remote_id: jid })
        .maybeSingle()

      if (findError) throw findError

      if (existing) {
        setSelectedChat(existing)
      } else {
        // Create placeholder
        const { data: created, error: createError } = await supabase
          .from('contacts')
          .upsert({
            instance_id: newChatInstanceId,
            remote_id: jid,
            name: cleanNumber,
            last_message: 'Iniciando conversa...',
            last_message_at: new Date().toISOString()
          }, { onConflict: 'instance_id,remote_id' })
          .select()
          .maybeSingle()

        if (createError) throw createError
        if (created) setSelectedChat(created)
      }
      setShowNewChatModal(false)
      setNewChatNumber('')
    } catch (err: any) {
      console.error('Error starting chat:', err)
      alert(`Erro: ${err.message || 'Não foi possível iniciar o chat.'}`)
    } finally {
      setLoading(false)
    }
  }

  const Avatar = ({ url, name, size = "md" }: { url?: string, name: string, size?: "sm" | "md" | "lg" }) => {
    const s = size === "sm" ? "w-8 h-8" : size === "lg" ? "w-12 h-12" : "w-11 h-11"
    const iconS = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-7 w-7" : "h-6 w-6"
    
    return (
      <div className={`${s} rounded-full bg-gray-200 flex-shrink-0 flex items-center justify-center overflow-hidden border border-gray-100 shadow-sm transition-transform hover:scale-105`}>
        {url ? (
          <img src={url} alt={name} className="w-full h-full object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />
        ) : (
          <User className={`${iconS} text-gray-400`} />
        )}
      </div>
    )
  }

  const formatWhatsAppName = (name: string, remoteId: string) => {
    // If name is just numbers or very similar to remoteId part, format as phone
    const cleanId = remoteId.split('@')[0]
    const isNumeric = /^\d+$/.test(name)
    
    if (isNumeric || name === cleanId) {
      const number = name && name !== cleanId ? name : cleanId
      if (number.startsWith('55') && (number.length === 12 || number.length === 13)) {
        const ddd = number.slice(2, 4)
        const part1 = number.length === 13 ? number.slice(4, 9) : number.slice(4, 8)
        const part2 = number.length === 13 ? number.slice(9) : number.slice(8)
        return `+55 (${ddd}) ${part1}-${part2}`
      }
    }
    return name
  }

  return (
    <DashboardLayout>
      <div className="h-[calc(100vh-112px)] flex bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xl ring-1 ring-black/5">
        {/* Sidebar */}
        <div className="w-80 border-r border-gray-100 flex flex-col bg-[#F7F9FA]">
          <div className="p-4 border-b border-gray-100 bg-white shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-extrabold text-[#111B21] tracking-tight">Conversas</h2>
              <div className="flex items-center gap-1">
                <button onClick={() => setShowNewChatModal(true)} className="p-2 hover:bg-emerald-50 rounded-full text-emerald-600 transition-all" title="Nova Conversa">
                  <MessageSquare className="h-5 w-5" />
                </button>
                <button onClick={() => { fetchInstances(); fetchChats(); }} className="p-2 hover:bg-gray-100 rounded-full text-[#54656F] transition-all">
                  <RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin text-emerald-500' : ''}`} />
                </button>
                <div className="group relative">
                  <button className="p-2 hover:bg-gray-100 rounded-full text-[#54656F] transition-all">
                    <Filter className="h-5 w-5" />
                  </button>
                  <div className="invisible group-hover:visible absolute top-full right-0 mt-2 w-56 bg-white border border-gray-200 rounded-2xl shadow-2xl z-50 p-3 animate-in fade-in zoom-in-95 backdrop-blur-xl">
                    <p className="text-[10px] font-bold text-gray-400 uppercase mb-2 px-1">Números Conectados</p>
                    <div className="space-y-1 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
                      {instances.map(inst => (
                        <label key={inst.id} className="flex items-center gap-3 p-2.5 hover:bg-emerald-50 rounded-xl cursor-pointer transition-colors group">
                          <input 
                            type="checkbox" 
                            checked={selectedInstanceIds.includes(inst.id)}
                            onChange={() => toggleInstanceFilter(inst.id)}
                            className="w-4 h-4 rounded-md text-emerald-500 focus:ring-emerald-500/20 border-gray-300"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-gray-700 truncate group-hover:text-emerald-700">{inst.name}</p>
                            <p className="text-[10px] text-gray-400 truncate tracking-tight">{inst.number || 'Pendente...'}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="relative group">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-[#54656F] transition-colors group-focus-within:text-emerald-500" />
              <input 
                type="text" 
                placeholder="Pesquisar conversas" 
                className="w-full bg-[#F0F2F5] border-none rounded-xl py-2.5 pl-10 pr-4 text-sm focus:ring-2 focus:ring-emerald-500/20 focus:bg-white text-gray-900 placeholder:text-[#54656F]/60 transition-all font-medium"
              />
            </div>
          </div>
          
          <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar">
            {loading && chats.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 opacity-40">
                <div className="w-10 h-10 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : chats.length === 0 ? (
              <div className="px-10 py-20 text-center opacity-30">
                <MessageSquare className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <p className="text-sm font-bold text-gray-600">Nenhuma conversa encontrada</p>
                <p className="text-[10px] text-gray-400 mt-1 uppercase tracking-widest">Conecte um número para começar</p>
              </div>
            ) : (
              chats.map(chat => (
                <div 
                  key={chat.id} 
                  onClick={() => setSelectedChat(chat)}
                  className={`p-3.5 rounded-2xl cursor-pointer flex gap-3.5 transition-all relative overflow-hidden group ${
                    selectedChat?.id === chat.id ? 'bg-white shadow-[0_4px_20px_-4px_rgba(0,0,0,0.1)] ring-1 ring-emerald-500/10' : 'hover:bg-white/60'
                  }`}
                >
                  <Avatar url={chat.profile_picture_url} name={chat.name} />
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start">
                      <h4 className="font-bold text-[#111B21] text-sm truncate tracking-tight">
                        {formatWhatsAppName(chat.name, chat.remote_id)}
                      </h4>
                      <span className="text-[10px] text-[#667781] font-bold">
                        {new Date(chat.last_message_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-[#667781] text-[12px] truncate mt-0.5 font-medium leading-relaxed">
                      {chat.last_message || (chat.media_type === 'image' ? '[Foto]' : chat.media_type === 'audio' ? '[Áudio]' : chat.media_type ? '[Arquivo]' : '')}
                    </p>
                    <div className="flex items-center gap-1.5 mt-2">
                       <span className="text-[9px] font-bold text-[#667781] bg-gray-100 px-2 py-0.5 rounded-md border border-gray-200/50 uppercase tracking-tighter shadow-sm">
                        {chat.instance_name}
                      </span>
                      {chat.instance_status !== 'CONNECTED' && (
                        <span className="text-[9px] font-black text-rose-500 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-100 uppercase flex items-center gap-0.5">
                          OFF
                        </span>
                      )}
                    </div>
                  </div>
                  {selectedChat?.id === chat.id && (
                    <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-emerald-500 rounded-r-full shadow-[2px_0_8px_rgba(16,185,129,0.3)]" />
                  )}
                </div>
              ))
            )}
          </div>
          
          <div className="p-4 bg-white border-t border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className={`w-3 h-3 rounded-full border-2 border-white ring-1 ${instances.some(i => i.status === 'CONNECTED') ? 'bg-emerald-500 ring-emerald-500/20' : 'bg-rose-500 ring-rose-500/20 shadow-none'}`} />
              <span className="text-[11px] font-black text-[#111B21] uppercase tracking-widest">
                {instances.some(i => i.status === 'CONNECTED') ? 'Online' : 'Offline'}
              </span>
            </div>
            <button onClick={() => fetchInstances()} className="text-[10px] font-black text-emerald-600 hover:text-emerald-700 uppercase p-1">Atualizar</button>
          </div>
        </div>

        {/* Chat Area */}
        <div className="flex-1 flex flex-col bg-[#F0F2F5] relative">
          {selectedChat ? (
            <>
              {/* Header */}
              <div className="px-6 py-3 border-b border-gray-100 flex items-center justify-between bg-white shadow-sm z-10">
                <div className="flex items-center gap-4">
                  <Avatar url={selectedChat.profile_picture_url} name={selectedChat.name} size="lg" />
                  <div className="min-w-0">
                    <h4 className="font-extrabold text-[#111B21] text-base tracking-tight truncate">
                      {formatWhatsAppName(selectedChat.name, selectedChat.remote_id)}
                    </h4>
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${selectedChat.instance_status === 'CONNECTED' ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)]' : 'bg-rose-500'}`} />
                      <p className="text-[10px] font-bold text-[#667781] uppercase tracking-widest">
                        {selectedChat.instance_status === 'CONNECTED' ? `Online via ${selectedChat.instance_name}` : 'Desconectado'}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-[#54656F]">
                  <button className="p-2.5 hover:bg-gray-100 rounded-full transition-all"><Phone className="h-5 w-5" /></button>
                  <button className="p-2.5 hover:bg-gray-100 rounded-full transition-all"><Search className="h-5 w-5" /></button>
                  <button className="p-2.5 hover:bg-gray-100 rounded-full transition-all"><MoreVertical className="h-5 w-5" /></button>
                </div>
              </div>

              {/* Messages Area - Background WhatsApp Pattern */}
              <div className="flex-1 overflow-y-auto p-8 space-y-4 custom-scrollbar relative" 
                   style={{backgroundImage: `url('https://i.pinimg.com/originals/97/c0/07/97c00759d90d748bfa819b091d7d9721.jpg')`, backgroundSize: '400px', backgroundBlendMode: 'overlay', backgroundColor: '#efeae2'}}>
                <div className="absolute inset-0 bg-[#efeae2]/92 -z-1" />
                
                {messages.map((msg, idx) => {
                  const isFirstInGroup = idx === 0 || messages[idx-1].from_me !== msg.from_me
                  return (
                    <div key={msg.id} className={`flex flex-col max-w-[85%] ${msg.from_me ? 'ml-auto items-end' : 'items-start'} ${isFirstInGroup ? 'mt-4' : 'mt-1'}`}>
                      <div className={`px-4 py-2.5 rounded-2xl text-[14px] shadow-[0_1px_1px_rgba(0,0,0,0.1)] relative group ${
                        msg.from_me 
                          ? 'bg-[#E7FFDB] text-[#111B21] rounded-tr-none' 
                          : 'bg-white text-[#111B21] rounded-tl-none ring-1 ring-black/5'
                      }`}>
                        {msg.media_url && (
                          <div className="mb-2 max-w-[300px] overflow-hidden rounded-lg">
                            {msg.media_type === 'image' && (
                              <img src={msg.media_url} alt="Shared" className="w-full h-auto cursor-pointer" onClick={() => window.open(msg.media_url)} />
                            )}
                            {msg.media_type === 'audio' && (
                              <audio controls className="max-w-full">
                                <source src={msg.media_url} />
                              </audio>
                            )}
                            {msg.media_type === 'video' && (
                              <video controls className="w-full">
                                <source src={msg.media_url} />
                              </video>
                            )}
                            {msg.media_type === 'document' && (
                              <a href={msg.media_url} target="_blank" className="flex items-center gap-2 p-3 bg-black/5 rounded-lg hover:bg-black/10 transition-colors">
                                <Paperclip className="h-4 w-4" />
                                <span className="text-xs font-medium truncate">Arquivo</span>
                              </a>
                            )}
                          </div>
                        )}
                        {msg.body && <p className="leading-relaxed whitespace-pre-wrap">{msg.body}</p>}
                        <div className={`flex items-center justify-end gap-1 mt-1 ${msg.from_me ? 'text-[#667781]' : 'text-[#667781]'} text-[10px] font-bold`}>
                          <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          {msg.from_me && (
                            <div className="flex items-center">
                              {msg.status === 'SENT' ? (
                                <Check className="h-3.5 w-3.5 text-gray-400" />
                              ) : (
                                <CheckCheck className={`h-3.5 w-3.5 ${msg.status === 'READ' ? 'text-sky-400' : 'text-gray-400'}`} />
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Chat Input Area */}
              <div className="p-4 bg-[#F0F2F5] border-t border-gray-200 shadow-[0_-4px_10px_rgba(0,0,0,0.02)]">
                <div className="flex items-center gap-2 px-3 py-2 bg-gray-50 rounded-xl border border-gray-200">
                  <button className="p-2 text-[#54656f] hover:bg-gray-200/50 rounded-lg transition-colors">
                    <Smile className="h-6 w-6" />
                  </button>
                  <label className="p-2 text-[#54656f] hover:bg-gray-200/50 rounded-lg transition-colors cursor-pointer">
                    <Paperclip className="h-6 w-6" />
                    <input type="file" className="hidden" onChange={handleFileUpload} />
                  </label>
                  <input 
                    type="text"
                    placeholder="Mensagem"
                    className="flex-1 bg-white border-transparent focus:ring-0 text-[15px] py-2 px-1 text-[#111B21] placeholder:text-[#667781]"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                  />
                  <button 
                    onClick={() => handleSendMessage()}
                    className={`p-2 rounded-lg transition-all ${
                      inputText.trim() ? 'bg-emerald-500 text-white shadow-md scale-105' : 'text-[#54656f]'
                    }`}
                  >
                    <Send className="h-5 w-5 ml-0.5" />
                  </button>
                </div>
                {selectedChat.instance_status !== 'CONNECTED' && (
                  <div className="mt-3 py-1.5 bg-rose-50 border border-rose-100 rounded-lg flex items-center justify-center gap-2">
                    <WifiOff className="h-3.5 w-3.5 text-rose-500" />
                    <p className="text-[10px] font-black text-rose-600 uppercase tracking-widest">
                      Conecte "{selectedChat.instance_name}" para responder
                    </p>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-12 bg-[#F0F2F5] relative overflow-hidden">
              <div className="absolute inset-x-0 bottom-0 h-1 bg-emerald-500 shadow-[0_-4px_20px_rgba(16,185,129,0.3)] anim-width" />
              <div className="w-24 h-24 bg-white shadow-2xl rounded-[2.5rem] flex items-center justify-center mb-8 border border-white/40 ring-1 ring-black/5 animate-bounce-subtle">
                <MessageSquare className="h-10 w-10 text-emerald-500" />
              </div>
              <h3 className="font-extrabold text-[#111B21] text-2xl tracking-tight mb-3">WhatsApp Web Labs</h3>
              <p className="text-[#667781] max-w-sm text-sm font-medium leading-relaxed">
                Gerencie todas as suas contas, contatos e conversas em uma interface única e veloz.
              </p>
              <div className="mt-12 flex items-center gap-3 py-2 px-4 bg-white/40 backdrop-blur-sm rounded-full border border-white/50 ring-1 ring-black/[0.02]">
                <Check className="h-4 w-4 text-emerald-500" />
                <span className="text-[11px] font-black text-[#111B21] uppercase tracking-[0.2em]">Criptografia Segura</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* New Chat Modal */}
      {showNewChatModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-gray-100 flex items-center justify-between">
              <h3 className="text-xl font-extrabold text-[#111B21]">Nova Conversa</h3>
              <button onClick={() => setShowNewChatModal(false)} className="p-2 hover:bg-gray-100 rounded-full text-gray-400">
                <Filter className="h-5 w-5 rotate-45" /> {/** Using Filter rotated as a close X for now */}
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1">Instância de Saída</label>
                <select 
                  value={newChatInstanceId}
                  onChange={(e) => setNewChatInstanceId(e.target.value)}
                  className="w-full bg-[#F0F2F5] border-none rounded-xl py-3 px-4 text-sm focus:ring-2 focus:ring-emerald-500/20 text-[#111B21] font-medium"
                >
                  {instances.filter(i => i.status === 'CONNECTED').map(inst => (
                    <option key={inst.id} value={inst.id}>{inst.name} ({inst.number || 'Conectado'})</option>
                  ))}
                  {instances.filter(i => i.status !== 'CONNECTED').length > 0 && (
                    <optgroup label="Desconectados">
                      {instances.filter(i => i.status !== 'CONNECTED').map(inst => (
                        <option key={inst.id} value={inst.id} disabled>{inst.name} (OFF)</option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest px-1">Número do Destinatário</label>
                <input 
                  type="text"
                  placeholder="Ex: 5541999999999"
                  value={newChatNumber}
                  onChange={(e) => setNewChatNumber(e.target.value)}
                  className="w-full bg-[#F0F2F5] border-none rounded-xl py-3 px-4 text-sm focus:ring-2 focus:ring-emerald-500/20 text-[#111B21] placeholder:text-[#54656F]/50 font-medium"
                />
              </div>
              <button 
                onClick={handleNewChat}
                disabled={!newChatNumber || !newChatInstanceId || loading}
                className="w-full bg-emerald-500 hover:bg-emerald-600 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-emerald-200 transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                {loading ? <RefreshCw className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
                <span>Iniciar Chat</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  )
}
