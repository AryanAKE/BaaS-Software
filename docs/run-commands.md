# Quick Run Commands

## Backend Server
```powershell
Set-Location "D:\Tezpur University MCA\3rd\MINOR PROJECTR\baas_platform-main\backend"; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

## BMS Battery Simulator
```powershell
Set-Location "D:\Tezpur University MCA\3rd\MINOR PROJECTR\baas_platform-main\backend"; .\.venv\Scripts\python.exe simulator/run_simulator.py
```

## Mobile Frontend (Expo Go)
```powershell
Set-Location "D:\Tezpur University MCA\3rd\MINOR PROJECTR\baas_platform-main\customer-mobile"; npx expo start -c
```
