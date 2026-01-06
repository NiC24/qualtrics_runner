import React, { useState, useEffect, useRef } from 'react';
import { uploadCSV, startRun, getStatus, getLogs, downloadReport } from './api';
import './index.css';

function App() {
  const [file, setFile] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [headers, setHeaders] = useState([]);
  const [preview, setPreview] = useState([]);
  const [method, setMethod] = useState('POST');
  const [url, setUrl] = useState('https://yul1.qualtrics.com/API/v3/...');
  const [body, setBody] = useState('{\n  "firstName": "{{FirstName}}",\n  "email": "{{Email}}"\n}');
  const [requestHeaders, setRequestHeaders] = useState('{\n  "Content-Type": "application/json",\n  "X-API-TOKEN": "YOUR_TOKEN"\n}');

  const [isRunning, setIsRunning] = useState(false);
  const [status, setStatus] = useState({ total: 0, processed: 0, success: 0, failed: 0 });
  const [logs, setLogs] = useState([]);
  const logsEndRef = useRef(null);

  const handleFileChange = async (e) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      try {
        const data = await uploadCSV(selectedFile);
        setSessionId(data.session_id);
        setHeaders(data.headers);
        setPreview(data.preview);
      } catch (err) {
        alert("Failed to upload CSV: " + err.message);
      }
    }
  };

  const handleRun = async () => {
    if (!sessionId) return alert("Please upload a CSV first");

    try {
      const config = {
        url,
        method,
        headers: JSON.parse(requestHeaders),
        body_template: JSON.parse(body),
        mapping: {}
      };

      await startRun(sessionId, config);
      setIsRunning(true);
      // Start polling
    } catch (err) {
      alert("Failed to start run: " + err.message);
    }
  };

  useEffect(() => {
    let interval;
    if (isRunning || (status.processed < status.total && status.total > 0)) {
      interval = setInterval(async () => {
        try {
          const s = await getStatus(sessionId);
          setStatus(s);
          const l = await getLogs(sessionId);
          setLogs(l);
          if (!s.is_running && s.processed === s.total && s.total > 0) {
            setIsRunning(false);
          }
        } catch (e) {
          console.error(e);
        }
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [sessionId, isRunning, status]);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  return (
    <div className="app-container">
      <header className="glass-header">
        <h1>Qualtrics API Runner</h1>
        <div className="status-badge">
          {isRunning ? <span className="running">Running...</span> : <span className="idle">Idle</span>}
        </div>
      </header>

      <main className="main-content">
        <section className="card upload-section">
          <h2>1. Data Source</h2>
          <div className="file-drop-area">
            <input type="file" onChange={handleFileChange} accept=".csv" id="file-upload" />
            <label htmlFor="file-upload" className="btn secondary">
              {file ? file.name : "Select CSV File"}
            </label>
          </div>
          {headers.length > 0 && (
            <div className="variables-list">
              <p className="hint">Available Variables (click to copy):</p>
              <div className="tags">
                {headers.map(h => (
                  <span key={h} className="tag" onClick={() => navigator.clipboard.writeText(`{{${h}}}`)}>
                    {`{{${h}}}`}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="card config-section">
          <h2>2. API Configuration</h2>
          <div className="form-group">
            <label>Method</label>
            <select value={method} onChange={e => setMethod(e.target.value)}>
              <option>GET</option>
              <option>POST</option>
              <option>PUT</option>
              <option>DELETE</option>
            </select>
          </div>
          <div className="form-group">
            <label>URL</label>
            <input type="text" value={url} onChange={e => setUrl(e.target.value)} />
          </div>
          <div className="form-group">
            <label>Headers (JSON)</label>
            <textarea className="code-input" value={requestHeaders} onChange={e => setRequestHeaders(e.target.value)} rows={4} />
          </div>
          <div className="form-group">
            <label>Body (JSON)</label>
            <textarea className="code-input" value={body} onChange={e => setBody(e.target.value)} rows={8} />
          </div>

          <button className="btn primary run-btn" onClick={handleRun} disabled={isRunning || !sessionId}>
            {isRunning ? 'Processing...' : 'Start Run'}
          </button>
        </section>

        <section className="card results-section">
          <div className="section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2>3. Execution Status</h2>
            <button
              className="btn secondary"
              onClick={async () => {
                try {
                  const blob = await downloadReport(sessionId);
                  const url = window.URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  link.href = url;
                  link.setAttribute('download', `run_report_${sessionId}.csv`);
                  document.body.appendChild(link);
                  link.click();
                  link.remove();
                } catch (err) {
                  alert("Failed to download report");
                }
              }}
              disabled={!sessionId || status.processed === 0}
            >
              Download Report
            </button>
          </div>
          <div className="stats-grid">
            <div className="stat-box">
              <span className="label">Total</span>
              <span className="value">{status.total}</span>
            </div>
            <div className="stat-box">
              <span className="label">Success</span>
              <span className="value success">{status.success}</span>
            </div>
            <div className="stat-box">
              <span className="label">Failed</span>
              <span className="value error">{status.failed}</span>
            </div>
          </div>

          <div className="logs-container">
            {logs.map((log, i) => (
              <div key={i} className={`log-entry ${log.level.toLowerCase()}`}>
                <span className="timestamp">{log.timestamp.split('T')[1].split('.')[0]}</span>
                <span className="level">{log.level}</span>
                <span className="message">{log.message}</span>
              </div>
            ))}
            <div ref={logsEndRef} />
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
