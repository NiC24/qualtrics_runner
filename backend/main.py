from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Dict, Any, List, Optional
import pandas as pd
import io
import uuid
from .runner import APIRunner

app = FastAPI()

# Allow CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, replace with specific frontend origin
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Store runners in memory for now (simplistic state management)
runners: Dict[str, APIRunner] = {}

class RunConfig(BaseModel):
    url: str
    method: str
    headers: Dict[str, str]
    body_template: Dict[str, Any] # The JSON body with {{placeholders}}
    mapping: Dict[str, str] # Map CSV headers to placeholders (or direct usage)

@app.post("/upload")
async def upload_csv(file: UploadFile = File(...)):
    if not file.filename.endswith('.csv'):
        raise HTTPException(status_code=400, detail="Invalid file type")
    
    content = await file.read()
    try:
        df = pd.read_csv(io.BytesIO(content))
        headers = df.columns.tolist()
        # Create a temporary ID for this session/file
        session_id = str(uuid.uuid4())
        # Store df temporarily? Or just return headers and send file again?
        # Better: Store DF in memory or save to temp disk. Memory is easier for MVP.
        runners[session_id] = APIRunner(df, session_id)
        
        return {"session_id": session_id, "headers": headers, "preview": df.head().to_dict(orient='records')}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to parse CSV: {str(e)}")

@app.post("/run/{session_id}")
async def start_run(session_id: str, config: RunConfig, background_tasks: BackgroundTasks):
    if session_id not in runners:
        raise HTTPException(status_code=404, detail="Session not found")
    
    runner = runners[session_id]
    if runner.is_running:
         raise HTTPException(status_code=400, detail="Run already in progress")

    background_tasks.add_task(runner.execute_run, config)
    return {"status": "started"}

@app.get("/status/{session_id}")
async def get_status(session_id: str):
    if session_id not in runners:
        raise HTTPException(status_code=404, detail="Session not found")
    
    runner = runners[session_id]
    return runner.get_status()

@app.get("/logs/{session_id}")
async def get_logs(session_id: str):
    if session_id not in runners:
        raise HTTPException(status_code=404, detail="Session not found")
    runner = runners[session_id]
    return runner.get_logs()

@app.get("/report/{session_id}")
async def get_report(session_id: str):
    if session_id not in runners:
        raise HTTPException(status_code=404, detail="Session not found")
    
    runner = runners[session_id]
    df = runner.get_results_df()
    
    stream = io.StringIO()
    df.to_csv(stream, index=False)
    response = Response(content=stream.getvalue(), media_type="text/csv")
    response.headers["Content-Disposition"] = f"attachment; filename=run_report_{session_id}.csv"
    return response
