@echo off
rem Compila Relevo.exe con el compilador que ya trae Windows. Solo hace falta una vez.
cd /d "%~dp0"
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /out:Relevo.exe /r:System.Windows.Forms.dll escritorio\Relevo.cs
if errorlevel 1 (echo No se pudo compilar.) else (echo Listo: abre Relevo.exe)
