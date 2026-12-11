@echo off
rem Compila Brigada.exe con el compilador que ya trae Windows. Solo hace falta una vez.
cd /d "%~dp0"
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /out:Brigada.exe /r:System.Windows.Forms.dll escritorio\Brigada.cs
if errorlevel 1 (echo No se pudo compilar.) else (echo Listo: abre Brigada.exe)
