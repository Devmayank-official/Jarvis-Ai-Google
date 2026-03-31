import React, { useState, useEffect, useRef } from 'react';
import { TerminalLog, LogType, ContextState, Turn, TerminalError } from './types';
import { Cpu } from 'lucide-react';
import { generateText } from './services/geminiService';
import { AVAILABLE_MODELS, DEFAULT_MODEL, APP_CONFIG, BASE_IDENTITY, CONTEXT_BEHAVIORS } from './constants';

interface RequestMetadata {
  model: string;
  context: string;
  memoryEnabled: boolean;
  memoryUsed: number;
  memoryLimit: number;
  temperature: number;
  maxTokens: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  latencyMs: number;
}

const App: React.FC = () => {
  // --- State ---
  const [input, setInput] = useState('');
  const [cursorPos, setCursorPos] = useState(0);
  const [logs, setLogs] = useState<TerminalLog[]>([]);
  const [theme, setTheme] = useState<'green' | 'red' | 'blue'>('green');
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentModel, setCurrentModel] = useState(DEFAULT_MODEL);
  const [context, setContext] = useState<string>('default');
  
  // Context State: Map context name to its full state (turns, memory, config)
  const [contextStates, setContextStates] = useState<Record<string, ContextState>>({});
  
  // Error History State
  const [errorHistory, setErrorHistory] = useState<TerminalError[]>([]);
  
  // Metadata State
  const [lastRequestMeta, setLastRequestMeta] = useState<RequestMetadata | null>(null);

  // Config State
  const [temperature, setTemperature] = useState(APP_CONFIG.temperature);
  const [maxTokens, setMaxTokens] = useState(APP_CONFIG.maxOutputTokens);

  // Voice State
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceGender, setVoiceGender] = useState<'male' | 'female'>('male');
  
  // Refs
  const outputRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const startTime = useRef<number>(Date.now());
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  
  // Session Stats Ref
  const sessionStats = useRef({
    totalRequests: 0,
    successfulRequests: 0,
    failedRequests: 0,
    modelSwitches: 0,
    totalTokens: 0,
    totalLatencyMs: 0
  });

  // --- Helpers ---

  // Context Helper
  const getContextState = (ctx: string): ContextState => {
    return contextStates[ctx] || { 
      turns: [], 
      memory: [], 
      summaries: [], 
      nextTurnId: 1, 
      memoryEnabled: false, 
      memoryLimit: 10 
    };
  };

  const updateContextState = (ctx: string, newState: Partial<ContextState>) => {
    setContextStates(prev => ({
      ...prev,
      [ctx]: { ...getContextState(ctx), ...newState }
    }));
  };

  // Voice Synthesis Handler
  const speak = (text: string) => {
    if (!voiceEnabled || !window.speechSynthesis) return;

    // Cancel current speech to prevent overlapping
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    
    // Voice Selection Logic
    const voices = voicesRef.current.length ? voicesRef.current : window.speechSynthesis.getVoices();
    voicesRef.current = voices;

    let selectedVoice = null;

    if (voiceGender === 'male') {
      selectedVoice = voices.find(v => 
        v.name.includes('David') || 
        v.name.includes('Daniel') || 
        v.name.includes('Google US English Male') ||
        v.name.toLowerCase().includes('male')
      );
    } else {
      selectedVoice = voices.find(v => 
        v.name.includes('Zira') || 
        v.name.includes('Samantha') || 
        v.name.includes('Google US English') ||
        v.name.toLowerCase().includes('female')
      );
    }

    if (selectedVoice) utterance.voice = selectedVoice;
    
    utterance.rate = 1;
    utterance.pitch = voiceGender === 'male' ? 0.9 : 1.1; // Slightly lower for male, higher for female
    
    window.speechSynthesis.speak(utterance);
  };

  const addLog = (content: string, type: LogType = 'output') => {
    setLogs(prev => [...prev, {
      id: Date.now().toString() + Math.random(),
      type,
      content,
      timestamp: Date.now()
    }]);
  };

  const reportError = (command: string, message: string, turnId?: number) => {
    addLog(message, 'error');
    setErrorHistory(prev => {
      const newError: TerminalError = {
        id: Date.now().toString() + Math.random(),
        command,
        message,
        timestamp: Date.now(),
        turnId,
        model: currentModel,
        context: context
      };
      const updatedHistory = [...prev, newError];
      if (updatedHistory.length > 5) {
        return updatedHistory.slice(updatedHistory.length - 5);
      }
      return updatedHistory;
    });
  };

  const formatUptime = (start: number) => {
    const diff = Date.now() - start;
    const seconds = Math.floor((diff / 1000) % 60);
    const minutes = Math.floor((diff / (1000 * 60)) % 60);
    const hours = Math.floor((diff / (1000 * 60 * 60)));
    return `${hours}h ${minutes}m ${seconds}s`;
  };

  const downloadJson = (data: any, filename: string) => {
    const jsonStr = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    addLog(`Exported data to ${filename}`, 'success');
    speak('Export complete.');
  };

  // --- Effects ---

  // Theme Handling
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'green') {
      root.style.setProperty('--theme-text', '#00ff00');
      root.style.setProperty('--theme-border', '#00ff00');
      root.style.setProperty('--theme-glow', '#00ff00');
      root.style.setProperty('--theme-terminal', '#001100');
    } else if (theme === 'red') {
      root.style.setProperty('--theme-text', '#ef4444');
      root.style.setProperty('--theme-border', '#ef4444');
      root.style.setProperty('--theme-glow', '#ef4444');
      root.style.setProperty('--theme-terminal', '#1a0505');
    } else if (theme === 'blue') {
      root.style.setProperty('--theme-text', '#00aaff');
      root.style.setProperty('--theme-border', '#00aaff');
      root.style.setProperty('--theme-glow', '#00aaff');
      root.style.setProperty('--theme-terminal', '#001122');
    }
  }, [theme]);

  // Startup & Voice Init
  useEffect(() => {
    const init = () => {
      addLog("Initializing J.A.R.V.I.S Protocol v3.0...", 'system');
      addLog("System Online. Shell Ready.", 'success');
      speak("System Online. J.A.R.V.I.S Shell Ready.");
      
      inputRef.current?.focus();
    };

    // Initialize voices (browser specific: Chrome needs onvoiceschanged)
    const loadVoices = () => {
      voicesRef.current = window.speechSynthesis.getVoices();
    };
    window.speechSynthesis.onvoiceschanged = loadVoices;
    loadVoices();

    setTimeout(init, 500);
  }, []);

  // Auto-scroll output
  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [logs]);

  // --- Command Logic ---

  const processCommand = async (cmd: string) => {
    if (!cmd.trim()) return;
    
    // Log input
    addLog(`${cmd}`, 'input');

    const lowerCmd = cmd.trim().toLowerCase();
    const parts = lowerCmd.split(' ');
    const primaryCmd = parts[0];
    const arg1 = parts[1];
    const args = parts.slice(1).join(' '); // full arguments string
    
    // Command Switch
    switch (primaryCmd) {
      case 'clear':
        setLogs([]);
        speak("Console cleared.");
        break;

      case 'help':
        addLog("Available Commands:", 'warning');
        addLog("  ask [query]    - Ask J.A.R.V.I.S AI", 'output');
        addLog("  summarize [txt]- Summarize text or 'last' output", 'output');
        addLog("  explain [topic]- Explain topic or 'last' output", 'output');
        addLog("  explain error  - Explain the last system error", 'output');
        addLog("  inspect last   - Inspect metadata of last AI request", 'output');
        addLog("  inspect session- Inspect session statistics", 'output');
        addLog("  errors last    - Show most recent failure", 'output');
        addLog("  memory         - Show memory status", 'output');
        addLog("  memory on|off  - Enable/Disable memory", 'output');
        addLog("  model          - Show current AI model", 'output');
        addLog("  model set [id] - Switch AI model", 'output');
        addLog("  cd             - Show current context", 'output');
        addLog("  cd [context]   - Switch context (coding, research, writing)", 'output');
        addLog("  config         - View current configuration", 'output');
        addLog("  config set [key] [val] - Modify settings", 'output');
        addLog("  theme list     - List available themes", 'output');
        addLog("  status         - Show system status report", 'output');
        addLog("  export [type]  - Export data (last, history, config, memory)", 'output');
        addLog("  weather [city] - Check weather", 'output');
        addLog("  currency       - Currency converter tools", 'output');
        addLog("  search [query] - Google search", 'output');
        break;

      case 'errors':
        if (arg1 === 'last') {
          const lastErr = errorHistory[errorHistory.length - 1];
          if (!lastErr) {
            addLog("No errors recorded in this session.", 'warning');
            speak("No errors recorded.");
          } else {
             const timeStr = new Date(lastErr.timestamp).toLocaleTimeString();
             const pad = (s: string) => s.padEnd(10, ' ');
             
             addLog("Last Error", 'system');
             addLog(`${pad('Time:')}${timeStr}`, 'output');
             addLog(`${pad('Command:')}${lastErr.command}`, 'output');
             addLog(`${pad('Model:')}${lastErr.model || 'unknown'}`, 'output');
             addLog(`${pad('Context:')}${lastErr.context || 'unknown'}`, 'output');
             addLog(`${pad('Reason:')}${lastErr.message}`, 'error');
             
             speak("Displaying last error details.");
          }
        } else {
           reportError(cmd, "Usage: errors last");
        }
        break;

      case 'inspect':
        if (arg1 === 'session') {
          const stats = sessionStats.current;
          const uptime = formatUptime(startTime.current);
          const avgLatency = stats.successfulRequests > 0 
            ? (stats.totalLatencyMs / stats.successfulRequests / 1000).toFixed(2) 
            : 'N/A';
          const ctxState = getContextState(context);
          
          const pad = (str: string) => str.padEnd(16, ' ');
          
          const report = [
            "Inspect: Session",
            `${pad('Uptime:')}${uptime}`,
            `${pad('Requests:')}${stats.totalRequests}`,
            `${pad('Successful:')}${stats.successfulRequests}`,
            `${pad('Failed:')}${stats.failedRequests}`,
            `${pad('Current Model:')}${currentModel}`,
            `${pad('Model Switches:')}${stats.modelSwitches}`,
            `${pad('Memory:')}${ctxState.memoryEnabled ? 'ON' : 'OFF'} (default limit: ${ctxState.memoryLimit})`,
            `${pad('Total Tokens:')}${stats.totalTokens}`,
            `${pad('Avg Latency:')}${avgLatency === 'N/A' ? 'N/A' : avgLatency + 's'}`
          ];
          
          report.forEach(r => addLog(r, 'output'));
          speak("Displaying session statistics.");
        } else if (arg1 === 'last') {
          if (!lastRequestMeta) {
            addLog("No AI requests recorded in this session.", 'warning');
            speak("No prior AI request found.");
          } else {
            const m = lastRequestMeta;
            const latencyStr = m.latencyMs < 1000 ? `${m.latencyMs}ms` : `${(m.latencyMs / 1000).toFixed(2)}s`;
            const pad = (str: string) => str.padEnd(14, ' ');
            
            const memoryLine = m.memoryEnabled 
              ? `on (${m.memoryUsed} items / ${m.memoryLimit} limit)` 
              : `off`;
            
            const lines = [
              "inspect: last request",
              `${pad('model:')}${m.model}`,
              `${pad('context:')}${m.context}`,
              `${pad('memory:')}${memoryLine}`,
              `${pad('tokens:')}${m.inputTokens} input / ${m.outputTokens} output / ${m.totalTokens} total`,
              `${pad('temperature:')}${m.temperature}`,
              `${pad('max-tokens:')}${m.maxTokens}`,
              `${pad('latency:')}${latencyStr}`
            ];
            
            lines.forEach(line => addLog(line, 'output'));
            speak("Inspecting last request metadata.");
          }
        } else {
          reportError(cmd, "Usage: inspect session | inspect last");
        }
        break;

      case 'cd':
        if (!arg1) {
          addLog(`Current Context: ${context}`, 'success');
          speak(`Current context is ${context}`);
        } else {
          const target = arg1.toLowerCase();
          
          if (target === '/' || target === '..') {
            setContext('default');
            addLog(`Context switched to: default`, 'success');
            speak(`Context switched to default mode.`);
          } else if (target in CONTEXT_BEHAVIORS) {
            setContext(target);
            addLog(`Context switched to: ${target}`, 'success');
            speak(`Context switched to ${target} mode.`);
          } else {
            reportError(cmd, `Error: Unknown context '${target}'. Available: default, coding, research, writing`);
          }
        }
        break;

      case 'memory':
        const curCtx = getContextState(context);
        
        if (!arg1) {
          addLog(`Memory Status [${context}]:`, 'system');
          addLog(`  State: ${curCtx.memoryEnabled ? 'ON' : 'OFF'}`, curCtx.memoryEnabled ? 'success' : 'error');
          addLog(`  Limit: ${curCtx.memoryLimit} turns`, 'output');
          // Each turn ID represents an interaction pair mostly, but we store turns individually.
          // Displaying count of individual messages or pairs? 
          // 'turns' in memory array count.
          addLog(`  Stored: ${curCtx.memory.length / 2} pairs (${curCtx.memory.length} msgs)`, 'output');
          speak(`Memory is ${curCtx.memoryEnabled ? 'enabled' : 'disabled'}.`);
        } else if (arg1 === 'on') {
          updateContextState(context, { memoryEnabled: true });
          addLog(`Memory enabled for context '${context}'.`, 'success');
          speak("Memory enabled.");
        } else if (arg1 === 'off') {
          updateContextState(context, { memoryEnabled: false });
          addLog(`Memory disabled for context '${context}'.`, 'warning');
          speak("Memory disabled.");
        } else if (arg1 === 'set') {
          const val = parseInt(parts[2]);
          if ([5, 10, 15].includes(val)) {
            updateContextState(context, { memoryLimit: val });
            addLog(`Memory limit set to ${val} turns for context '${context}'.`, 'success');
            speak(`Memory limit set to ${val}.`);
          } else {
            reportError(cmd, `Error: Invalid limit. Allowed values: 5, 10, 15.`);
          }
        } else {
          reportError(cmd, "Usage: memory | memory on | memory off | memory set 5|10|15");
        }
        break;
      
      case 'theme':
        if (arg1 === 'list') {
          const themes = ['green', 'red', 'blue'];
          addLog('--- INSTALLED THEMES ---', 'system');
          themes.forEach(t => {
            const active = theme === t ? '*' : ' ';
            const status = theme === t ? '(current)' : '';
            addLog(` ${active} ${t.padEnd(8)} ${status}`, 'output');
          });
          speak("Listing themes.");
        } else {
          reportError(cmd, "Usage: theme list. To change theme, use 'config set theme [color]'");
        }
        break;

      case 'date':
        const dateStr = new Date().toString();
        addLog(dateStr, 'success');
        speak(`Current date and time is ${new Date().toLocaleTimeString()}`);
        break;

      case 'uptime':
        const uptime = formatUptime(startTime.current);
        addLog(`System Uptime: ${uptime}`, 'system');
        speak(`System has been running for ${uptime}`);
        break;

      case 'whoami':
        addLog("User: admin@jarvis-core", 'success');
        addLog("Access Level: UNLIMITED", 'warning');
        speak("You are the Administrator. Access level unlimited.");
        break;
      
      case 'status':
        const currentUptime = formatUptime(startTime.current);
        const ctxStatus = getContextState(context);
        const pad = (str: string) => str.padEnd(14, ' ');
        
        const statusReport = [
          '-- STATUS --',
          `${pad('model:')}${currentModel} (preview)`,
          `${pad('context:')}${context}`,
          '',
          '-- MEMORY --',
          `${pad('enabled:')}${ctxStatus.memoryEnabled ? 'YES' : 'NO'}`,
          `${pad('turns:')}${ctxStatus.memory.length / 2} / ${ctxStatus.memoryLimit}`,
          '',
          '-- CONFIG --',
          `${pad('voice:')}${voiceEnabled ? 'enabled' : 'disabled'} (${voiceGender})`,
          `${pad('temperature:')}${temperature}`,
          `${pad('max-tokens:')}${maxTokens}`,
          '',
          '-- SESSION --',
          `${pad('uptime:')}${currentUptime}`
        ].join('\n');
        
        addLog(statusReport, 'output');
        speak("System status nominal.");
        break;

      case 'history':
        const historyLogs = logs.filter(l => l.type === 'input');
        if (historyLogs.length === 0) {
          reportError(cmd, "No history found.");
        } else {
          addLog("Command History:", 'system');
          historyLogs.forEach((l, i) => {
            addLog(`${i + 1}. ${l.content}`, 'output');
          });
        }
        break;
      
      case 'model':
        if (!arg1) {
          addLog(`Current AI Model: ${currentModel}`, 'success');
          speak(`Current model is ${currentModel}`);
        } else if (arg1 === 'list') {
          addLog('--- Available Gemini Models ---', 'system');
          AVAILABLE_MODELS.forEach(m => {
            const isCurrent = m.id === currentModel ? ' *' : '';
            addLog(`${m.name} (${m.id})${isCurrent}`, 'output');
          });
          speak('Listing available models.');
        } else if (arg1 === 'set') {
          const targetId = parts[2];
          if (!targetId) {
            reportError(cmd, 'Usage: model set [model-id]');
          } else {
            const exists = AVAILABLE_MODELS.find(m => m.id === targetId);
            if (exists) {
              setCurrentModel(targetId);
              sessionStats.current.modelSwitches++;
              addLog(`Model switched to: ${exists.name} (${targetId})`, 'success');
              speak(`Model switched to ${exists.name}`);
            } else {
               setCurrentModel(targetId);
               sessionStats.current.modelSwitches++;
               addLog(`Custom Model set: ${targetId}`, 'warning');
               speak(`Custom model set.`);
            }
          }
        } else {
           reportError(cmd, "Usage: model | model list | model set [id]");
        }
        break;

      case 'export':
        if (!arg1) {
          reportError(cmd, "Usage: export [last | history | config | memory]");
        } else if (arg1 === 'config') {
          const configData = {
            theme,
            voice: { enabled: voiceEnabled, gender: voiceGender },
            ai: { model: currentModel, temperature, maxTokens },
            system: { version: '3.0', timestamp: Date.now() }
          };
          downloadJson(configData, 'jarvis_config.json');
        } else if (arg1 === 'memory') {
          const ctxState = getContextState(context);
          if (!ctxState || ctxState.memory.length === 0) {
              addLog(`No memory recorded for context '${context}'.`, 'warning');
          } else {
              const exportData = {
                context,
                timestamp: Date.now(),
                config: {
                  limit: ctxState.memoryLimit,
                  enabled: ctxState.memoryEnabled
                },
                memory: ctxState.memory // Exporting Turn[] structure
              };
              downloadJson(exportData, `jarvis_memory_${context}_${Date.now()}.json`);
          }
        } else if (arg1 === 'history') {
          // Group inputs with their outputs from terminal logs
          const historyExport: any[] = [];
          let currentEntry: any = null;

          for (const log of logs) {
            if (log.type === 'input') {
              if (currentEntry) historyExport.push(currentEntry);
              currentEntry = {
                command: log.content,
                timestamp: log.timestamp,
                outputs: []
              };
            } else if (currentEntry) {
              currentEntry.outputs.push({
                type: log.type,
                content: log.content,
                timestamp: log.timestamp
              });
            }
          }
          if (currentEntry) historyExport.push(currentEntry);

          if (historyExport.length === 0) {
            reportError(cmd, "No history to export.");
          } else {
            downloadJson(historyExport, `jarvis_history_${Date.now()}.json`);
          }
        } else if (arg1 === 'last') {
          let lastInputIndex = -1;
          for (let i = logs.length - 1; i >= 0; i--) {
            if (logs[i].type === 'input') {
              lastInputIndex = i;
              break;
            }
          }

          if (lastInputIndex === -1) {
             reportError(cmd, "No previous commands found to export.");
          } else {
            const cmdLog = logs[lastInputIndex];
            const outputLogs = logs.slice(lastInputIndex + 1);
            const exportData = {
              command: cmdLog.content,
              timestamp: cmdLog.timestamp,
              outputs: outputLogs.map(l => ({ type: l.type, content: l.content, timestamp: l.timestamp }))
            };
            downloadJson(exportData, `jarvis_last_cmd_${Date.now()}.json`);
          }
        } else {
           reportError(cmd, "Usage: export [last | history | config | memory]");
        }
        break;

      case 'config':
        if (!arg1) {
          // Display Config
          addLog('--- SYSTEM CONFIGURATION ---', 'system');
          addLog(`  Theme          : ${theme.toUpperCase()}`, 'output');
          addLog(`  Voice Status   : ${voiceEnabled ? 'ENABLED' : 'DISABLED'}`, voiceEnabled ? 'success' : 'error');
          addLog(`  Voice Persona  : ${voiceGender.toUpperCase()}`, 'output');
          addLog(`  AI Model       : ${currentModel}`, 'output');
          addLog(`  Context        : ${context}`, 'output');
          addLog(`  Temperature    : ${temperature}`, 'output');
          addLog(`  Max Tokens     : ${maxTokens}`, 'output');
          speak("Displaying system configuration.");
        } else if (arg1 === 'reset') {
          // Reset Config
          setTheme('green');
          setVoiceEnabled(true);
          setVoiceGender('male');
          setTemperature(APP_CONFIG.temperature);
          setMaxTokens(APP_CONFIG.maxOutputTokens);
          setContext('default');
          addLog("Configuration restored to factory defaults.", 'success');
          speak("Configuration reset to defaults.");
        } else if (arg1 === 'set') {
          const key = parts[2];
          const val = parts[3];

          if (!key || !val) {
            reportError(cmd, 'Usage: config set [key] [value]');
            addLog('Keys: theme, voice.enabled, voice.persona, temperature, max-tokens', 'warning');
            break;
          }

          switch (key) {
            case 'theme':
              if (['green', 'red', 'blue'].includes(val)) {
                setTheme(val as any);
                addLog(`Configuration updated: Theme set to ${val.toUpperCase()}`, 'success');
                speak(`Theme set to ${val}.`);
              } else {
                reportError(cmd, 'Error: Theme must be green, red, or blue.');
              }
              break;
            
            case 'voice.enabled':
            case 'voice.status':
              if (['on', 'true', 'enabled'].includes(val)) {
                setVoiceEnabled(true);
                addLog('Configuration updated: Voice Module ENABLED', 'success');
                speak("Voice enabled.");
              } else if (['off', 'false', 'disabled'].includes(val)) {
                setVoiceEnabled(false);
                addLog('Configuration updated: Voice Module DISABLED', 'warning');
                window.speechSynthesis.cancel();
              } else {
                reportError(cmd, 'Error: Value must be on/off.');
              }
              break;

            case 'voice.persona':
            case 'voice.gender':
              if (val === 'male' || val === 'female') {
                setVoiceGender(val as any);
                addLog(`Configuration updated: Voice Persona set to ${val.toUpperCase()}`, 'success');
                speak(`${val} voice activated.`);
              } else {
                 reportError(cmd, 'Error: Persona must be male or female.');
              }
              break;

            case 'temperature':
              const tempNum = parseFloat(val);
              if (!isNaN(tempNum) && tempNum >= 0 && tempNum <= 2) {
                setTemperature(tempNum);
                addLog(`Configuration updated: Temperature set to ${tempNum}`, 'success');
                speak(`Temperature set to ${tempNum}.`);
              } else {
                reportError(cmd, 'Error: Temperature must be a number between 0.0 and 2.0.');
              }
              break;

            case 'max-tokens':
            case 'tokens':
              const tokenNum = parseInt(val);
              if (!isNaN(tokenNum) && tokenNum > 0) {
                setMaxTokens(tokenNum);
                addLog(`Configuration updated: Max Tokens set to ${tokenNum}`, 'success');
                speak(`Max tokens set to ${tokenNum}.`);
              } else {
                reportError(cmd, 'Error: Max tokens must be a positive integer.');
              }
              break;

            default:
              reportError(cmd, `Error: Unknown configuration key '${key}'`);
          }
        } else {
           reportError(cmd, "Usage: config | config set [key] [value] | config reset");
        }
        break;

      case 'search':
      case 'google':
        if (!args) {
          reportError(cmd, "Usage: search [query]");
        } else {
          addLog(`Redirecting to global network: "${args}"`, 'system');
          speak(`Searching for ${args}`);
          window.open(`https://www.google.com/search?q=${encodeURIComponent(args)}`, '_blank');
        }
        break;

      case 'weather':
        if (!args) {
          reportError(cmd, "Usage: weather [city]");
        } else {
          addLog(`Scanning meteorological data for ${args}...`, 'system');
          try {
            const res = await fetch(`https://wttr.in/${args}?format=%C+%t+Humidity:%h+Wind:%w`);
            if (res.ok) {
               const weatherData = await res.text();
               addLog(`[${args.toUpperCase()}]: ${weatherData.trim()}`, 'success');
               
               const speakText = weatherData
                 .replace('+', 'plus ')
                 .replace(':', ' is ')
                 .replace('C', ' degrees celsius');
                 
               speak(`The weather in ${args} is ${speakText}`);
            } else {
               throw new Error("Network Error");
            }
          } catch (e) {
            // Weather failure is simulated, so we log warning but maybe not a critical error history unless strictly needed.
            // But user asked for failed command logging.
            reportError(cmd, `Warning: Unable to connect to satellite. Using simulated data.`);
            
            const temps = [12, 15, 22, 28, 9, 30];
            const conds = ["Clear", "Cloudy", "Rain", "Mist", "Sunny"];
            const winds = ["10km/h", "5km/h", "20km/h", "0km/h"];
            const humidity = ["40%", "65%", "80%", "30%"];

            const randTemp = temps[Math.floor(Math.random() * temps.length)];
            const randCond = conds[Math.floor(Math.random() * conds.length)];
            const randWind = winds[Math.floor(Math.random() * winds.length)];
            const randHum = humidity[Math.floor(Math.random() * humidity.length)];

            const simStr = `${randCond} ${randTemp}°C Humidity:${randHum} Wind:${randWind} (Simulated)`;
            addLog(`[${args.toUpperCase()}]: ${simStr}`, 'warning');
            speak(`Unable to connect to satellite. Simulated weather for ${args} is ${randCond}, ${randTemp} degrees.`);
          }
        }
        break;

      case 'currency':
      case 'exchange':
      case 'curr':
        if (arg1 === '--list') {
          addLog('Fetching global currency data...', 'system');
          try {
            const res = await fetch('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies.json');
            if (!res.ok) throw new Error("Failed to fetch list");
            const data = await res.json();
            
            // 1. Top 10 Fiat (Power & Usage)
            const fiatList = [
              'usd', 'eur', 'jpy', 'gbp', 'cny', 'aud', 'cad', 'chf', 'hkd', 'sgd'
            ];

            // 2. Top Crypto (Market Cap - approximation of availability)
            const cryptoList = [
              'btc', 'eth', 'bnb', 'sol', 'xrp', 'ada', 'avax', 'doge', 'dot', 'trx', 'matic', 'link', 'ltc', 'bch', 'uni'
            ];

            // 3. Precious Metals
            const metalList = [
              'xau', 'xag', 'xpt', 'xpd'
            ];

            const formatList = (list: string[]) => {
                const available = list.filter(code => data[code]);
                if (available.length === 0) return null;
                return available.map(code => `${code.toUpperCase()}: ${data[code]}`).join('\n');
            };

            const fiatOutput = formatList(fiatList);
            const cryptoOutput = formatList(cryptoList);
            const metalOutput = formatList(metalList);

            if (fiatOutput) {
                addLog('--- TOP 10 FIAT CURRENCIES (Power & Usage) ---', 'success');
                addLog(fiatOutput, 'output');
            }
            if (cryptoOutput) {
                addLog('--- TOP CRYPTO CURRENCIES (Market Cap) ---', 'success');
                addLog(cryptoOutput, 'output');
            }
            if (metalOutput) {
                addLog('--- PRECIOUS METALS ---', 'success');
                addLog(metalOutput, 'output');
            }
            
            speak("Here are the top currencies, cryptocurrencies, and precious metals available.");
          } catch (e) {
            reportError(cmd, "Failed to load currency list.");
            speak("Failed to load currency list.");
          }
          break;
        }

        let amount = 1;
        let from = '';
        let to = '';

        if (!isNaN(Number(arg1))) {
          amount = parseFloat(arg1);
          from = parts[2];
          to = parts[3];
        } else {
          amount = 1;
          from = arg1;
          to = parts[2];
        }

        if (!from || !to) {
          reportError(cmd, 'Usage: currency [amount] [from] [to] OR currency --list');
          addLog('Example: currency 100 usd eur', 'warning');
          speak("Please specify amount, source currency, and target currency.");
          break;
        }

        if (amount <= 0) {
          reportError(cmd, 'Error: Amount must be a positive number greater than zero.');
          speak("The amount must be a positive number.");
          break;
        }

        if (!/^[a-zA-Z]{3,10}$/.test(from) || !/^[a-zA-Z]{3,10}$/.test(to)) {
           reportError(cmd, 'Error: Invalid currency code format. Use 3-letter codes like USD, EUR.');
           speak("Invalid currency code format.");
           break;
        }

        from = from.toLowerCase();
        to = to.toLowerCase();

        addLog(`Converting ${amount} ${from.toUpperCase()} to ${to.toUpperCase()}...`, 'system');

        try {
          const res = await fetch(`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${from}.json`);
          
          if (!res.ok) {
            reportError(cmd, `Error: Source currency '${from.toUpperCase()}' not supported or found.`);
            speak(`Source currency ${from} not found.`);
            break;
          }
          
          const data = await res.json();
          
          if (!data[from]) {
             throw new Error("Invalid response structure");
          }

          const rates = data[from];
          const rate = rates[to];

          if (rate === undefined) {
             reportError(cmd, `Error: Target currency '${to.toUpperCase()}' not available from this source.`);
             speak(`Target currency ${to} not available.`);
             break;
          }

          const result = amount * rate;
          const output = `${amount} ${from.toUpperCase()} = ${result.toFixed(2)} ${to.toUpperCase()}`;
          
          addLog(output, 'success');
          addLog(`Exchange Rate: 1 ${from.toUpperCase()} = ${rate} ${to.toUpperCase()}`, 'system');
          speak(`${amount} ${from} is ${result.toFixed(2)} ${to}`);
        } catch (e) {
          console.error(e);
          reportError(cmd, "Network Error: Unable to fetch exchange rates.");
          speak("Unable to connect to financial servers.");
        }
        break;
      
      case 'summarize':
        // Recover case-sensitive arguments for better summarization
        const rawArgs = cmd.trim().split(' ').slice(1).join(' ');
        let contentToSummarize = '';

        if (!rawArgs) {
          reportError(cmd, 'Usage: summarize [text] | summarize last');
          break;
        }

        if (rawArgs.toLowerCase() === 'last') {
           // Find last successful AI response
           // logs are ordered oldest to newest. Reverse to find latest.
           const lastAiLog = [...logs].reverse().find(l => l.type === 'success');
           if (!lastAiLog) {
             reportError(cmd, 'Error: No previous AI output found to summarize.');
             break;
           }
           contentToSummarize = lastAiLog.content;
        } else {
           contentToSummarize = rawArgs;
        }

        setIsProcessing(true);
        addLog('Analyzing content...', 'system');
        sessionStats.current.totalRequests++;

        const sumStart = Date.now();

        try {
          const summaryPrompt = `Please summarize the following text:\n\n${contentToSummarize}`;
          
          const summaryIdentity = `You are a strict summarization tool. 
          Output format:
          Summary:
          - [Main Point]
          - [Detail]
          
          Rules:
          1. Keep it short.
          2. Use bullet points.
          3. No intro/outro text.
          4. Terminal-friendly formatting.`;

          const { text: result, usage } = await generateText(
            summaryPrompt, 
            currentModel,
            {
              temperature: 0.3, 
              maxOutputTokens: 1024,
              systemInstruction: summaryIdentity
            },
            [] // Empty history
          );

          sessionStats.current.successfulRequests++;
          sessionStats.current.totalLatencyMs += (Date.now() - sumStart);
          if (usage) {
            sessionStats.current.totalTokens += usage.totalTokenCount;
          }

          addLog(result, 'success');
          speak("Summary complete.");

        } catch (e: any) {
          sessionStats.current.failedRequests++;
          reportError(cmd, `Summary failed: ${e.message}`);
          speak("Summarization failed.");
        } finally {
          setIsProcessing(false);
        }
        break;

      case 'explain':
        // Recover arguments
        const explainArgs = cmd.trim().split(' ').slice(1).join(' ');

        if (!explainArgs) {
          reportError(cmd, 'Usage: explain [topic] | explain last | explain error');
          break;
        }

        // --- EXPLAIN ERROR ---
        if (explainArgs.toLowerCase() === 'error') {
           const lastError = errorHistory[errorHistory.length - 1];
           if (!lastError) {
             addLog("No error available to explain.", 'warning');
             speak("No error available to explain.");
             break;
           }

           setIsProcessing(true);
           addLog("Analyzing failure context...", 'system');
           sessionStats.current.totalRequests++;
           const errStart = Date.now();

           try {
             const errorPrompt = `Error Command: ${lastError.command}\nError Message: ${lastError.message}\nContext: ${lastError.context || 'none'}`;
             const systemInstr = "Explain the error briefly and practically for a terminal user. Output format:\nExplanation:\n- What happened\n- Likely cause\n- Suggested action";
             
             const { text: result, usage } = await generateText(
               errorPrompt,
               currentModel, 
               {
                 temperature: 0.3,
                 maxOutputTokens: 256,
                 systemInstruction: systemInstr
               },
               [] // No memory
             );
             
             sessionStats.current.successfulRequests++;
             sessionStats.current.totalLatencyMs += (Date.now() - errStart);
             if (usage) sessionStats.current.totalTokens += usage.totalTokenCount;

             addLog(result, 'success');
             speak("Error explanation generated.");

           } catch (e: any) {
             sessionStats.current.failedRequests++;
             reportError(cmd, `Explanation failed: ${e.message}`);
           } finally {
             setIsProcessing(false);
           }
           break; // Stop here
        }

        // --- EXPLAIN CONTENT (Topic or Last Output) ---
        let contentToExplain = '';
        if (explainArgs.toLowerCase() === 'last') {
           // Find last successful AI response
           const lastAiLog = [...logs].reverse().find(l => l.type === 'success');
           if (!lastAiLog) {
             reportError(cmd, 'Error: No previous AI output found to explain.');
             break;
           }
           contentToExplain = lastAiLog.content;
        } else {
           contentToExplain = explainArgs;
        }

        setIsProcessing(true);
        addLog(`Generating explanation for: "${explainArgs === 'last' ? 'Last Output' : explainArgs}"...`, 'system');
        sessionStats.current.totalRequests++;
        const explainStart = Date.now();

        try {
          const explainPrompt = `Please explain the following:\n\n${contentToExplain}`;

          const explainIdentity = `You are an expert technical tutor.
          Output format:
          Explanation:
          1. [Step/Concept 1]
          2. [Step/Concept 2]

          Rules:
          1. Break down complex ideas into simple steps.
          2. Be concise.
          3. Use numbered lists.
          4. No markdown headers.
          5. Plain text only.`;

          const { text: result, usage } = await generateText(
            explainPrompt,
            currentModel,
            {
              temperature: 0.3,
              maxOutputTokens: 1024,
              systemInstruction: explainIdentity
            },
            [] // Empty history
          );

          sessionStats.current.successfulRequests++;
          sessionStats.current.totalLatencyMs += (Date.now() - explainStart);
          if (usage) {
            sessionStats.current.totalTokens += usage.totalTokenCount;
          }

          addLog(result, 'success');
          speak("Explanation generated.");

        } catch (e: any) {
          sessionStats.current.failedRequests++;
          reportError(cmd, `Explanation failed: ${e.message}`);
          speak("Could not generate explanation.");
        } finally {
          setIsProcessing(false);
        }
        break;

      case 'ask':
      case 'ai':
        if (!args) {
          reportError(cmd, "Usage: ask [prompt]");
        } else {
          setIsProcessing(true);
          const currentCtx = getContextState(context);
          // Show thinking log
          addLog(`Processing with ${currentModel} (Temp: ${temperature}, MaxTokens: ${maxTokens}, Context: ${context})...`, 'system');
          if (currentCtx.memoryEnabled) {
             addLog(`Memory active: ${currentCtx.memory.length} msgs / ${currentCtx.memoryLimit} turn limit.`, 'system');
          }

          const turnId = currentCtx.nextTurnId;
          const reqStart = Date.now();
          sessionStats.current.totalRequests++;

          try {
            // Concatenate base identity with context behavior
            const systemInstruction = `${BASE_IDENTITY} ${CONTEXT_BEHAVIORS[context] || ''}`.trim();
            
            // 1-2-3. Create User Turn and Append
            const userTurn: Turn = { 
              id: turnId, 
              role: 'user', 
              content: args, 
              timestamp: Date.now() 
            };
            
            // Temporary update local copy for generation
            let nextTurns = [...currentCtx.turns, userTurn];
            let nextMemory = [...currentCtx.memory];
            
            if (currentCtx.memoryEnabled) {
              nextMemory.push(userTurn);
            }

            // 4. Compose AI input using memory only
            // Map Turn[] to ChatMessage[] for API
            const historyForApi = nextMemory.filter(t => t.role !== 'user' || t.id !== turnId).map(t => ({
              role: t.role,
              content: t.content
            }));
            
            // Note: generateText appends the *prompt* (args) automatically as the last user message.
            // But we already added it to 'nextMemory'.
            // generateText expects `history` to NOT include the current prompt if we pass prompt as arg 1.
            // So pass `historyForApi` which excludes current turn ID user message?
            // Actually, `generateText` implementation appends the prompt.
            // So we just pass the *previous* memory.
            const previousMemory = currentCtx.memoryEnabled ? currentCtx.memory : [];
            const apiHistory = previousMemory.map(t => ({ role: t.role, content: t.content }));

            // 5. Receive AI output
            const { text: response, usage } = await generateText(args, currentModel, {
              temperature,
              maxOutputTokens: maxTokens,
              systemInstruction: systemInstruction
            }, apiHistory);
            
            const latency = Date.now() - reqStart;

            sessionStats.current.successfulRequests++;
            sessionStats.current.totalLatencyMs += latency;
            if (usage) {
              sessionStats.current.totalTokens += usage.totalTokenCount;
            }

            setLastRequestMeta({
              model: currentModel,
              context: context,
              memoryEnabled: currentCtx.memoryEnabled,
              memoryUsed: currentCtx.memory.length,
              memoryLimit: currentCtx.memoryLimit,
              temperature: temperature,
              maxTokens: maxTokens,
              inputTokens: usage?.promptTokenCount ?? 0,
              outputTokens: usage?.candidatesTokenCount ?? 0,
              totalTokens: usage?.totalTokenCount ?? ((usage?.promptTokenCount??0) + (usage?.candidatesTokenCount??0)),
              latencyMs: latency
            });
            
            addLog(response, 'success');
            speak(response.substring(0, 100)); 

            // 6. Create Assistant Turn
            const assistantTurn: Turn = {
              id: turnId,
              role: 'model',
              content: response,
              timestamp: Date.now()
            };

            // 7. Append Assistant Turn
            nextTurns.push(assistantTurn);
            if (currentCtx.memoryEnabled) {
              nextMemory.push(assistantTurn);
              
              // Enforce Limit (Sliding Window)
              // Limit is in "turns" (pairs). Max items = limit * 2.
              const maxItems = currentCtx.memoryLimit * 2;
              if (nextMemory.length > maxItems) {
                // Keep the last N items
                nextMemory = nextMemory.slice(-maxItems);
              }
            }

            // 8. Increment nextTurnId and Update State
            updateContextState(context, {
              turns: nextTurns,
              memory: nextMemory,
              nextTurnId: turnId + 1
            });

          } catch (error: any) {
            sessionStats.current.failedRequests++;
            if (error.message.includes('404') || error.message.includes('not found')) {
              reportError(cmd, `Error: Model '${currentModel}' not found.`, turnId);
              speak("Selected model is not available.");
            } else {
              reportError(cmd, `AI Error: ${error.message}`, turnId);
              speak("An error occurred while processing your request.");
            }
          } finally {
            setIsProcessing(false);
          }
        }
        break;

      default:
        reportError(cmd, `Command not recognized: '${primaryCmd}'`);
        speak("Command not recognized.");
        break;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      processCommand(input);
      setInput('');
      setCursorPos(0);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInput(val);
    setCursorPos(e.target.selectionStart || val.length);
  };

  const handleSelect = (e: React.SyntheticEvent<HTMLInputElement>) => {
    setCursorPos(e.currentTarget.selectionStart || 0);
  };

  // --- Render Helpers ---

  const getLogColor = (type: LogType) => {
    switch (type) {
      case 'error': return 'text-red-500';     
      case 'success': return 'text-green-400'; 
      case 'system': return 'text-blue-400';   
      case 'warning': return 'text-yellow-400';
      case 'input': return 'text-white';       
      default: return 'text-jarvis-text';      
    }
  };

  return (
    <div className="flex flex-col gap-6 w-full text-jarvis-text font-mono h-screen max-h-screen p-4 overflow-hidden transition-colors duration-500 relative">
      
      {/* Header */}
      <div className="relative text-center p-4 border-b-2 border-jarvis-border shrink-0 transition-colors duration-500">
        <h1 className="text-3xl font-bold tracking-widest drop-shadow-[0_0_5px_rgba(var(--theme-glow))]">
          J.A.R.V.I.S <span className="text-xs align-top opacity-70">SHELL</span>
        </h1>
        <div className="absolute top-4 right-4 flex gap-4 text-xs text-jarvis-dim hidden md:flex font-bold">
             <div>VOICE: <span className={voiceEnabled ? "text-green-400" : "text-red-500"}>{voiceEnabled ? "ON" : "OFF"}</span></div>
             <div>TYPE: <span className="text-blue-400">{voiceGender.toUpperCase()}</span></div>
        </div>
      </div>

      {/* Main Terminal Window */}
      <div 
        id="terminal-window" 
        className="flex-1 border-2 border-jarvis-border bg-jarvis-terminal rounded-xl p-4 shadow-glow flex flex-col relative overflow-hidden transition-all duration-500"
      >
        {/* Output Log */}
        <div ref={outputRef} className="flex-1 overflow-y-auto mb-4 space-y-2 pr-2">
          {logs.map((log) => (
            <div key={log.id} className={`${getLogColor(log.type)} break-words`}>
              {/* Prefix for input logs only */}
              {log.type === 'input' ? <span className="opacity-50 mr-2">{">>"}</span> : null}
              {log.content}
            </div>
          ))}
          {isProcessing && <div className="text-jarvis-dim animate-pulse">Computing response...</div>}
        </div>

        {/* Input Line */}
        <div className="flex items-center gap-2 border-t border-jarvis-dim pt-3 shrink-0 transition-colors duration-500">
          <span className="text-jarvis-text font-bold">
             jarvis@{context}[{currentModel}]:~$
          </span>
          
          <div className="relative flex-1 h-6">
            {/* Visual Input Overlay with Blinking Block Cursor */}
            <div className="absolute inset-0 pointer-events-none flex items-center whitespace-pre overflow-hidden text-white">
              <span>{input.substring(0, cursorPos)}</span>
              <span className="cursor-block h-[1.2em] w-[0.6em] bg-jarvis-text opacity-70">
                {input[cursorPos] || ' '}
              </span>
              <span>{input.substring(cursorPos + 1)}</span>
            </div>

            {/* Hidden Real Input */}
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={handleInputChange}
              onSelect={handleSelect}
              onKeyDown={handleKeyDown}
              className="absolute inset-0 w-full h-full opacity-0 bg-transparent border-none outline-none text-transparent caret-transparent p-0 m-0"
              autoComplete="off"
              autoFocus
              disabled={isProcessing}
            />
          </div>

          <button onClick={() => processCommand(input)} className="hover:text-white text-jarvis-dim">
            <Cpu size={20} />
          </button>
        </div>
      </div>
      
      {/* Footer Status */}
      <div className="text-xs text-center text-jarvis-dim shrink-0">
        SYSTEM STATUS: ONLINE<br/>
        MODULES: CORE, VOICE, AI, WEB
      </div>

    </div>
  );
};

export default App;