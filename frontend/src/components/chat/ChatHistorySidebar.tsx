import React, { useState, useMemo } from 'react';
import { MessageSquare, Trash2, Plus, Search, X } from 'lucide-react';
import type { ChatSummary } from '@/types/chat';
import { ConfirmModal } from '@components/journal';

interface ChatHistorySidebarProps {
    isOpen: boolean;
    chats: ChatSummary[];
    activeChatId: string | null;
    error?: string | null;
    onClose: () => void;
    onSelectChat: (chatId: string) => void;
    onDeleteChat: (chatId: string) => void;
    onNewChat: () => void;
}

export const ChatHistorySidebar: React.FC<ChatHistorySidebarProps> = ({
    isOpen,
    chats,
    activeChatId,
    error,
    onClose,
    onSelectChat,
    onDeleteChat,
    onNewChat,
}) => {
    const [searchQuery, setSearchQuery] = useState('');
    const [chatToDelete, setChatToDelete] = useState<string | null>(null);

    const filteredChats = useMemo(() => {
        if (!searchQuery.trim()) return chats;
        const q = searchQuery.toLowerCase();
        return chats.filter(chat => (chat.title || 'New chat').toLowerCase().includes(q));
    }, [chats, searchQuery]);

    return (
        <>
            {isOpen && (
                <div
                    className="fixed inset-0 bg-scrim z-40 min-[900px]:hidden"
                    onClick={onClose}
                />
            )}

            <aside
                className={`
                    w-80 bg-panel border-line flex-shrink-0

                    fixed right-0 top-0 h-full z-50
                    transition-transform duration-300
                    ${isOpen ? 'translate-x-0' : 'translate-x-full'}

                    min-[900px]:static min-[900px]:translate-x-0 min-[900px]:z-auto
                    min-[900px]:h-full
                    min-[900px]:transition-[width] min-[900px]:duration-200 min-[900px]:overflow-hidden
                    ${isOpen ? 'min-[900px]:w-80 min-[900px]:border-s' : 'min-[900px]:w-0 min-[900px]:border-s-0'}
                `}
            >
                <div className="w-80 h-full flex flex-col bg-panel">
                    <div className="px-4 pt-4 pb-3 border-b border-line space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-[18px] font-semibold text-ink m-0">
                                Chat History
                            </h2>
                            <div className="flex items-center gap-1">
                                <button
                                    type="button"
                                    onClick={onNewChat}
                                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-control btn-primary transition-colors cursor-pointer"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    New
                                </button>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    aria-label="Close chat history"
                                    className="w-9 h-9 inline-flex items-center justify-center rounded-control text-muted-ink hover:text-ink hover:bg-paper transition-colors min-[900px]:hidden cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                        <div className="relative">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-ink" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search chats..."
                                aria-label="Search chats"
                                className="w-full pl-8 pr-8 py-1.5 text-sm rounded-control bg-paper border border-line outline-none focus:border-ink transition-colors text-ink placeholder:text-muted-ink"
                            />
                            {searchQuery && (
                                <button
                                    onClick={() => setSearchQuery('')}
                                    aria-label="Clear chat search"
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-ink hover:text-ink transition-colors"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto py-2 scrollbar-theme">
                        {error && (
                            <p role="alert" className="px-4 py-2 text-xs text-danger m-0">
                                {error}
                            </p>
                        )}
                        {filteredChats.length === 0 ? (
                            <p className="text-sm text-center py-8 text-muted-ink">
                                {searchQuery ? 'No matching chats' : 'No chats yet'}
                            </p>
                        ) : (
                            filteredChats.map(chat => (
                                <div
                                    key={chat.id}
                                    onClick={() => onSelectChat(chat.id)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            onSelectChat(chat.id);
                                        }
                                    }}
                                    role="button"
                                    tabIndex={0}
                                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors group cursor-pointer ${
                                        chat.id === activeChatId
                                            ? 'bg-paper'
                                            : 'hover:bg-paper/60'
                                    }`}
                                >
                                    <MessageSquare className={`w-4 h-4 mt-0.5 shrink-0 ${
                                        chat.id === activeChatId ? 'text-brand-text' : 'text-muted-ink'
                                    }`} />
                                    <div className="flex-1 min-w-0">
                                        <p className={`text-sm truncate ${
                                            chat.id === activeChatId ? 'text-brand-text font-medium' : 'text-ink'
                                        }`}>
                                            {chat.title || 'New chat'}
                                        </p>
                                        <p className="text-xs text-muted-ink mt-0.5">
                                            {chat.message_count} message{chat.message_count !== 1 ? 's' : ''}
                                            {' · '}
                                            {new Date(chat.updated_at).toLocaleDateString()}
                                        </p>
                                    </div>
                                    <button
                                        onClick={(e) => { e.stopPropagation(); setChatToDelete(chat.id); }}
                                        aria-label={`Delete chat ${chat.title || 'New chat'}`}
                                        className="md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 p-1 rounded-control hover:bg-panel text-muted-ink hover:text-danger transition-all shrink-0 mt-0.5"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            ))
                        )}
                    </div>

                    <div className="p-4 border-t border-line text-xs text-muted-ink">
                        {filteredChats.length} of {chats.length} chat{chats.length !== 1 ? 's' : ''}
                    </div>
                </div>
            </aside>

            <ConfirmModal
                isOpen={chatToDelete !== null}
                title="Delete Chat"
                message={`Delete "${chats.find(c => c.id === chatToDelete)?.title || 'this chat'}"? This action cannot be undone.`}
                confirmLabel="Delete"
                variant="danger"
                onConfirm={() => { onDeleteChat(chatToDelete!); setChatToDelete(null); }}
                onCancel={() => setChatToDelete(null)}
            />
        </>
    );
};
