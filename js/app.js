// ===== AI API 调用工具 - 主应用逻辑 =====
class AIApiTool {
    constructor() {
        this.configs = [];
        this.currentConfigId = null;
        this.currentModel = null;
        this.models = [];
        this.chats = [];
        this.currentChatId = null;
        this.isLoading = false;
        this.abortController = null;
        this.init();
    }
    init() {
        this.loadData();
        this.bindEvents();
        this.renderConfigs();
        this.renderChats();
        this.updateUI();
    }
    // ===== 数据持久化 =====
    loadData() {
        try {
            this.configs = JSON.parse(localStorage.getItem('aiapi_configs') || '[]');
            this.chats = JSON.parse(localStorage.getItem('aiapi_chats') || '[]');
            this.currentConfigId = localStorage.getItem('aiapi_current_config') || null;
            this.currentChatId = localStorage.getItem('aiapi_current_chat') || null;
            this.currentModel = localStorage.getItem('aiapi_current_model') || null;
        } catch (e) {
            console.error('加载数据失败:', e);
            this.configs = [];
            this.chats = [];
        }
    }
    saveData() {
        localStorage.setItem('aiapi_configs', JSON.stringify(this.configs));
        localStorage.setItem('aiapi_chats', JSON.stringify(this.chats));
        if (this.currentConfigId) localStorage.setItem('aiapi_current_config', this.currentConfigId);
        if (this.currentChatId) localStorage.setItem('aiapi_current_chat', this.currentChatId);
        if (this.currentModel) localStorage.setItem('aiapi_current_model', this.currentModel);
    }
    // ===== 配置管理 =====
    addConfig(config) {
        const id = 'cfg_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        this.configs.push({ ...config, id });
        this.saveData();
        this.renderConfigs();
        return id;
    }
    updateConfig(id, updates) {
        const index = this.configs.findIndex(c => c.id === id);
        if (index !== -1) {
            this.configs[index] = { ...this.configs[index], ...updates };
            this.saveData();
            this.renderConfigs();
            if (this.currentConfigId === id) {
                this.updateUI();
            }
        }
    }
    deleteConfig(id) {
        if (!confirm('确定要删除这个配置吗？')) return;
        this.configs = this.configs.filter(c => c.id !== id);
        if (this.currentConfigId === id) {
            this.currentConfigId = null;
            this.currentModel = null;
            this.models = [];
        }
        this.saveData();
        this.renderConfigs();
        this.updateUI();
        this.showToast('配置已删除', 'success');
    }
    getCurrentConfig() {
        return this.configs.find(c => c.id === this.currentConfigId);
    }
    selectConfig(id) {
        this.currentConfigId = id;
        this.currentModel = null;
        this.models = [];
        this.saveData();
        this.renderConfigs();
        this.updateUI();
        this.loadModels();
    }
    // ===== 模型管理 =====
    async loadModels() {
        const config = this.getCurrentConfig();
        if (!config) return;
        const modelSelect = document.getElementById('modelSelect');
        modelSelect.innerHTML = '<option value="">加载中...</option>';
        // 如果有自定义模型，直接使用
        if (config.customModels && config.customModels.trim()) {
            this.models = config.customModels.split(',').map(m => m.trim()).filter(Boolean);
            this.renderModels();
            return;
        }
        try {
            const response = await fetch(`${this.normalizeBaseUrl(config.apiBase)}/models`, {
                headers: {
                    'Authorization': `Bearer ${config.apiKey}`
                }
            });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            const data = await response.json();
            if (data.data && Array.isArray(data.data)) {
                this.models = data.data.map(m => m.id).sort();
            } else {
                throw new Error('返回数据格式不正确');
            }
            this.renderModels();
        } catch (error) {
            console.error('获取模型列表失败:', error);
            this.models = [];
            modelSelect.innerHTML = '<option value="">获取模型失败，请手动填写</option>';
            this.showToast(`获取模型失败: ${error.message}`, 'error');
        }
    }
    renderModels() {
        const modelSelect = document.getElementById('modelSelect');
        if (this.models.length === 0) {
            modelSelect.innerHTML = '<option value="">无可用模型</option>';
            return;
        }
        modelSelect.innerHTML = '<option value="">请选择模型</option>' +
            this.models.map(m => `<option value="${m}" ${m === this.currentModel ? 'selected' : ''}>${m}</option>`).join('');
    }
    normalizeBaseUrl(url) {
        return url.replace(/\/+$/, '');
    }
    // ===== 聊天管理 =====
    createNewChat() {
        const id = 'chat_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        const chat = {
            id,
            title: '新对话',
            messages: [],
            createdAt: Date.now(),
            configId: this.currentConfigId,
            model: this.currentModel
        };
        this.chats.unshift(chat);
        this.currentChatId = id;
        this.saveData();
        this.renderChats();
        this.renderMessages();
        this.updateUI();
        return id;
    }
    deleteChat(id) {
        if (!confirm('确定要删除这个对话吗？')) return;
        this.chats = this.chats.filter(c => c.id !== id);
        if (this.currentChatId === id) {
            this.currentChatId = this.chats.length > 0 ? this.chats[0].id : null;
        }
        this.saveData();
        this.renderChats();
        this.renderMessages();
        this.showToast('对话已删除', 'success');
    }
    selectChat(id) {
        this.currentChatId = id;
        const chat = this.getCurrentChat();
        if (chat && chat.configId) {
            this.currentConfigId = chat.configId;
            this.currentModel = chat.model;
        }
        this.saveData();
        this.renderChats();
        this.renderConfigs();
        this.renderMessages();
        this.updateUI();
        if (this.currentConfigId && this.models.length === 0) {
            this.loadModels();
        }
    }
    getCurrentChat() {
        return this.chats.find(c => c.id === this.currentChatId);
    }
    addMessage(chatId, role, content) {
        const chat = this.chats.find(c => c.id === chatId);
        if (chat) {
            chat.messages.push({ role, content, timestamp: Date.now() });
            // 更新对话标题（第一条用户消息）
            if (role === 'user' && chat.messages.filter(m => m.role === 'user').length === 1) {
                chat.title = content.substring(0, 30) + (content.length > 30 ? '...' : '');
            }
            this.saveData();
            this.renderChats();
        }
    }
    // ===== 发送消息 =====
    async sendMessage() {
        const input = document.getElementById('messageInput');
        const content = input.value.trim();
        if (!content) return;
        if (this.isLoading) return;
        // 检查配置和模型
        if (!this.currentConfigId) {
            this.showToast('请先选择一个 API 配置', 'warning');
            return;
        }
        if (!this.currentModel) {
            this.showToast('请先选择一个模型', 'warning');
            return;
        }
        // 如果没有当前对话，创建一个
        if (!this.currentChatId) {
            this.createNewChat();
        }
        const chatId = this.currentChatId;
        const config = this.getCurrentConfig();
        // 添加用户消息
        this.addMessage(chatId, 'user', content);
        input.value = '';
        this.adjustTextareaHeight();
        this.renderMessages();
        this.scrollToBottom();
        // 显示加载状态
        this.isLoading = true;
        this.abortController = new AbortController();
        this.updateStatus('loading', '正在生成回复...');
        this.showTypingIndicator();
        try {
            const chat = this.chats.find(c => c.id === chatId);
            const messages = chat.messages.map(m => ({
                role: m.role,
                content: m.content
            }));
            const response = await fetch(`${this.normalizeBaseUrl(config.apiBase)}/chat/completions`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${config.apiKey}`
                },
                body: JSON.stringify({
                    model: this.currentModel,
                    messages: messages,
                    stream: false,
                    temperature: 0.7
                }),
                signal: this.abortController.signal
            });
            if (!response.ok) {
                const errorText = await response.text();
                let errorMsg = `HTTP ${response.status}`;
                try {
                    const errorData = JSON.parse(errorText);
                    errorMsg = errorData.error?.message || errorData.message || errorMsg;
                } catch (e) {}
                throw new Error(errorMsg);
            }
            const data = await response.json();
            const assistantContent = data.choices?.[0]?.message?.content || '（无回复内容）';
            this.removeTypingIndicator();
            this.addMessage(chatId, 'assistant', assistantContent);
            this.renderMessages();
            this.scrollToBottom();
            this.updateStatus('connected', '就绪');
        } catch (error) {
            this.removeTypingIndicator();
            if (error.name === 'AbortError') {
                this.addMessage(chatId, 'assistant', '⚠️ 生成已取消');
            } else {
                this.addMessage(chatId, 'assistant', `❌ 错误: ${error.message}`);
            }
            this.renderMessages();
            this.scrollToBottom();
            this.updateStatus('error', '出错了');
            this.showToast(`请求失败: ${error.message}`, 'error');
        } finally {
            this.isLoading = false;
            this.abortController = null;
        }
    }
    stopGeneration() {
        if (this.abortController) {
            this.abortController.abort();
        }
    }
    // ===== 渲染 =====
    renderConfigs() {
        const container = document.getElementById('configList');
        if (this.configs.length === 0) {
            container.innerHTML = '<div class="empty-state">暂无配置，点击 + 添加</div>';
            return;
        }
        container.innerHTML = this.configs.map(config => `
            <div class="config-item ${config.id === this.currentConfigId ? 'active' : ''}" data-id="${config.id}">
                <div class="config-item-icon">🔗</div>
                <div class="config-item-info">
                    <div class="config-item-name">${this.escapeHtml(config.name)}</div>
                    <div class="config-item-url">${this.escapeHtml(config.apiBase)}</div>
                </div>
                <div class="config-item-actions">
                    <button class="config-action-btn edit" data-id="${config.id}" title="编辑">✏️</button>
                    <button class="config-action-btn delete" data-id="${config.id}" title="删除">🗑️</button>
                </div>
            </div>
        `).join('');
        // 绑定点击事件
        container.querySelectorAll('.config-item').forEach(item => {
            item.addEventListener('click', (e) => {
                if (e.target.closest('.config-action-btn')) return;
                this.selectConfig(item.dataset.id);
            });
        });
        container.querySelectorAll('.config-action-btn.edit').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openConfigModal(btn.dataset.id);
            });
        });
        container.querySelectorAll('.config-action-btn.delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.deleteConfig(btn.dataset.id);
            });
        });
    }
    renderChats() {
        const container = document.getElementById('historyList');
        if (this.chats.length === 0) {
            container.innerHTML = '<div class="empty-state">暂无对话</div>';
            return;
        }
        container.innerHTML = this.chats.map(chat => `
            <div class="history-item ${chat.id === this.currentChatId ? 'active' : ''}" data-id="${chat.id}">
                <span class="history-item-icon">💬</span>
                <span class="history-item-title">${this.escapeHtml(chat.title)}</span>
                <button class="history-item-delete" data-id="${chat.id}" title="删除">×</button>
            </div>
        `).join('');
        container.querySelectorAll('.history-item').forEach(item => {
            item.addEventListener('click', (e) => {
                if (e.target.closest('.history-item-delete')) return;
                this.selectChat(item.dataset.id);
            });
        });
        container.querySelectorAll('.history-item-delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.deleteChat(btn.dataset.id);
            });
        });
    }
    renderMessages() {
        const welcomeScreen = document.getElementById('welcomeScreen');
        const messagesContainer = document.getElementById('messagesContainer');
        const chat = this.getCurrentChat();
        if (!chat || chat.messages.length === 0) {
            welcomeScreen.style.display = 'flex';
            messagesContainer.innerHTML = '';
            return;
        }
        welcomeScreen.style.display = 'none';
        messagesContainer.innerHTML = chat.messages.map(msg => this.renderMessage(msg)).join('');
    }
    renderMessage(msg) {
        const isUser = msg.role === 'user';
        const isError = msg.content.startsWith('❌') || msg.content.startsWith('⚠️');
        const avatar = isUser ? '👤' : '🤖';
        const roleName = isUser ? '你' : 'AI';
        return `
            <div class="message-wrapper">
                <div class="message ${msg.role} ${isError ? 'error' : ''}">
                    <div class="message-avatar">${avatar}</div>
                    <div class="message-content">
                        <div class="message-role">${roleName}</div>
                        <div class="message-bubble">${this.formatMessage(msg.content)}</div>
                    </div>
                </div>
            </div>
        `;
    }
    showTypingIndicator() {
        const messagesContainer = document.getElementById('messagesContainer');
        const indicator = document.createElement('div');
        indicator.className = 'message-wrapper';
        indicator.id = 'typingIndicator';
        indicator.innerHTML = `
            <div class="message assistant">
                <div class="message-avatar">🤖</div>
                <div class="message-content">
                    <div class="message-role">AI</div>
                    <div class="message-bubble">
                        <div class="typing-indicator">
                            <span class="typing-dot"></span>
                            <span class="typing-dot"></span>
                            <span class="typing-dot"></span>
                        </div>
                    </div>
                </div>
            </div>
        `;
        messagesContainer.appendChild(indicator);
        this.scrollToBottom();
    }
    removeTypingIndicator() {
        const indicator = document.getElementById('typingIndicator');
        if (indicator) indicator.remove();
    }
    // ===== 简单 Markdown 渲染 =====
    formatMessage(text) {
        if (!text) return '';
        let html = this.escapeHtml(text);
        // 代码块 ```code```
        html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
            return `<pre><code class="language-${lang}">${code}</code></pre>`;
        });
        // 行内代码 `code`
        html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
        // 粗体 **text**
        html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        // 斜体 *text*
        html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
        // 标题 ### text
        html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
        html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
        html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');
        // 无序列表 - item
        html = html.replace(/^- (.+)$/gm, '<li>$1</li>');
        html = html.replace(/(<li>.*<\/li>\n?)+/g, (match) => `<ul>${match}</ul>`);
        // 有序列表 1. item
        html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');
        html = html.replace(/(<li>.*<\/li>\n?)+/g, (match) => {
            if (match.includes('<ul>')) return match;
            return `<ol>${match}</ol>`;
        });
        // 链接 [text](url)
        html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
        return html;
    }
    // ===== UI 更新 =====
    updateUI() {
        const config = this.getCurrentConfig();
        const display = document.getElementById('currentConfigDisplay');
        const sendBtn = document.getElementById('sendBtn');
        if (config) {
            let html = `<div class="config-badge"><span class="dot"></span>${this.escapeHtml(config.name)}</div>`;
            if (this.currentModel) {
                html += `<div class="model-badge">${this.escapeHtml(this.currentModel)}</div>`;
            }
            display.innerHTML = html;
        } else {
            display.innerHTML = '<span class="no-config">未选择配置</span>';
        }
        sendBtn.disabled = this.isLoading || !config || !this.currentModel;
    }
    updateStatus(type, text) {
        const indicator = document.getElementById('statusIndicator');
        indicator.className = type;
        indicator.textContent = text;
    }
    // ===== 配置弹窗 =====
    openConfigModal(configId = null) {
        const modal = document.getElementById('configModal');
        const form = document.getElementById('configForm');
        const title = document.getElementById('modalTitle');
        form.reset();
        document.getElementById('configId').value = '';
        if (configId) {
            const config = this.configs.find(c => c.id === configId);
            if (config) {
                title.textContent = '编辑 API 配置';
                document.getElementById('configId').value = config.id;
                document.getElementById('configName').value = config.name;
                document.getElementById('apiBase').value = config.apiBase;
                document.getElementById('apiKey').value = config.apiKey;
                document.getElementById('customModels').value = config.customModels || '';
            }
        } else {
            title.textContent = '添加 API 配置';
        }
        modal.classList.add('active');
        setTimeout(() => document.getElementById('configName').focus(), 100);
    }
    closeConfigModal() {
        document.getElementById('configModal').classList.remove('active');
    }
    saveConfigFromForm(e) {
        e.preventDefault();
        const id = document.getElementById('configId').value;
        const config = {
            name: document.getElementById('configName').value.trim(),
            apiBase: document.getElementById('apiBase').value.trim(),
            apiKey: document.getElementById('apiKey').value.trim(),
            customModels: document.getElementById('customModels').value.trim()
        };
        if (id) {
            this.updateConfig(id, config);
            this.showToast('配置已更新', 'success');
        } else {
            const newId = this.addConfig(config);
            this.selectConfig(newId);
            this.showToast('配置已添加', 'success');
        }
        this.closeConfigModal();
    }
    // ===== 导出对话 =====
    exportChat() {
        const chat = this.getCurrentChat();
        if (!chat || chat.messages.length === 0) {
            this.showToast('没有可导出的对话', 'warning');
            return;
        }
        const content = chat.messages.map(m => {
            const role = m.role === 'user' ? '用户' : 'AI';
            return `【${role}】\n${m.content}\n`;
        }).join('\n---\n\n');
        const fullContent = `对话标题: ${chat.title}\n导出时间: ${new Date().toLocaleString()}\n模型: ${chat.model || '未指定'}\n\n${'='.repeat(50)}\n\n${content}`;
        const blob = new Blob([fullContent], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${chat.title}_${new Date().toISOString().slice(0, 10)}.txt`;
        a.click();
        URL.revokeObjectURL(url);
        this.showToast('对话已导出', 'success');
    }
    clearCurrentChat() {
        const chat = this.getCurrentChat();
        if (!chat) return;
        if (!confirm('确定要清空当前对话的所有消息吗？')) return;
        chat.messages = [];
        chat.title = '新对话';
        this.saveData();
        this.renderChats();
        this.renderMessages();
        this.showToast('对话已清空', 'success');
    }
    // ===== 工具方法 =====
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
    scrollToBottom() {
        const chatContainer = document.getElementById('chatContainer');
        setTimeout(() => {
            chatContainer.scrollTop = chatContainer.scrollHeight;
        }, 50);
    }
    adjustTextareaHeight() {
        const input = document.getElementById('messageInput');
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, 200) + 'px';
    }
    showToast(message, type = 'info') {
        const container = document.getElementById('toastContainer');
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        container.appendChild(toast);
        setTimeout(() => toast.remove(), 3000);
    }
    // ===== 事件绑定 =====
    bindEvents() {
        // 发送按钮
        document.getElementById('sendBtn').addEventListener('click', () => this.sendMessage());
        // 输入框
        const input = document.getElementById('messageInput');
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });
        input.addEventListener('input', () => {
            this.adjustTextareaHeight();
            document.getElementById('charCount').textContent = input.value.length + ' 字';
        });
        // 配置相关
        document.getElementById('addConfigBtn').addEventListener('click', () => this.openConfigModal());
        document.getElementById('closeModalBtn').addEventListener('click', () => this.closeConfigModal());
        document.getElementById('cancelConfigBtn').addEventListener('click', () => this.closeConfigModal());
        document.getElementById('configForm').addEventListener('submit', (e) => this.saveConfigFromForm(e));
        // 点击弹窗外部关闭
        document.getElementById('configModal').addEventListener('click', (e) => {
            if (e.target.id === 'configModal') this.closeConfigModal();
        });
        // API Key 显示切换
        document.getElementById('toggleKeyVisibility').addEventListener('click', () => {
            const input = document.getElementById('apiKey');
            input.type = input.type === 'password' ? 'text' : 'password';
        });
        // 模型选择
        document.getElementById('modelSelect').addEventListener('change', (e) => {
            this.currentModel = e.target.value;
            this.saveData();
            this.updateUI();
        });
        // 刷新模型
        document.getElementById('refreshModelsBtn').addEventListener('click', () => {
            if (this.currentConfigId) {
                this.loadModels();
            } else {
                this.showToast('请先选择配置', 'warning');
            }
        });
        // 新建对话
        document.getElementById('newChatBtn').addEventListener('click', () => this.createNewChat());
        // 清空对话
        document.getElementById('clearChatBtn').addEventListener('click', () => this.clearCurrentChat());
        // 导出对话
        document.getElementById('exportBtn').addEventListener('click', () => this.exportChat());
        // 侧边栏收起
        document.getElementById('toggleSidebar').addEventListener('click', () => {
            document.getElementById('sidebar').classList.toggle('collapsed');
        });
        // ESC 关闭弹窗
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeConfigModal();
            }
        });
    }
}
// ===== 启动应用 =====
document.addEventListener('DOMContentLoaded', () => {
    window.app = new AIApiTool();
});