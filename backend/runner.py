import pandas as pd
import httpx
import logging
import asyncio
from typing import Dict, Any, List
from datetime import datetime
from tenacity import retry, stop_after_attempt, wait_fixed, retry_if_exception_type

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class APIRunner:
    def __init__(self, df: pd.DataFrame, session_id: str):
        self.df = df
        self.session_id = session_id
        self.is_running = False
        self.total_rows = len(df)
        self.processed_rows = 0
        self.successful_rows = 0
        self.failed_rows = 0
        self.logs = []
        self.results = []

    def get_status(self):
        return {
            "is_running": self.is_running,
            "total": self.total_rows,
            "processed": self.processed_rows,
            "success": self.successful_rows,
            "failed": self.failed_rows
        }
    
    def get_logs(self):
        return self.logs

    def get_results_df(self):
        """Convert results list to a DataFrame."""
        if not self.results:
            return pd.DataFrame()
        return pd.DataFrame(self.results)

    def substitute_template(self, template: Any, row: pd.Series) -> Any:
        """Recursively substitute {{placeholder}} in the template with values from the row."""
        if isinstance(template, str):
            # Simple substitution logic
            # We iterate over the row keys and replace {{key}} with value
            result = template
            for key, value in row.items():
                placeholder = f"{{{{{key}}}}}"
                if placeholder in result:
                     result = result.replace(placeholder, str(value))
            return result
        elif isinstance(template, dict):
            return {k: self.substitute_template(v, row) for k, v in template.items()}
        elif isinstance(template, list):
            return [self.substitute_template(item, row) for item in template]
        else:
            return template

    @retry(stop=stop_after_attempt(3), wait=wait_fixed(2), retry=retry_if_exception_type(httpx.RequestError))
    async def _make_request(self, client: httpx.AsyncClient, method: str, url: str, headers: Dict, json_body: Any):
        response = await client.request(method, url, headers=headers, json=json_body)
        response.raise_for_status()
        return response

    async def execute_run(self, config):
        self.is_running = True
        self.logs.append({"timestamp": datetime.now().isoformat(), "level": "INFO", "message": "Run started"})
        
        async with httpx.AsyncClient() as client:
            for index, row in self.df.iterrows():
                try:
                    # Prepare the request
                    url = self.substitute_template(config.url, row)
                    headers = config.headers # Assume headers don't need substitution for now, or add later
                    body = self.substitute_template(config.body_template, row)
                    
                    method = config.method
                    
                    self.logs.append({"timestamp": datetime.now().isoformat(), "level": "DEBUG", "message": f"Processing row {index+1}", "data": body})

                    # Execute with retry
                    try:
                        resp = await self._make_request(client, method, url, headers, body)
                        self.successful_rows += 1
                        self.logs.append({"timestamp": datetime.now().isoformat(), "level": "INFO", "message": f"Row {index+1} success", "status": resp.status_code})
                        self.results.append({"row_index": index, "status": "success", "response": resp.text})
                    except Exception as req_err:
                        self.failed_rows += 1
                        self.logs.append({"timestamp": datetime.now().isoformat(), "level": "ERROR", "message": f"Row {index+1} failed after retries: {str(req_err)}"})
                        self.results.append({"row_index": index, "status": "failed", "error": str(req_err)})

                except Exception as e:
                    self.failed_rows += 1
                    self.logs.append({"timestamp": datetime.now().isoformat(), "level": "ERROR", "message": f"Row {index+1} unexpected error: {str(e)}"})
                
                self.processed_rows += 1
        
        self.is_running = False
        self.logs.append({"timestamp": datetime.now().isoformat(), "level": "INFO", "message": "Run completed"})
