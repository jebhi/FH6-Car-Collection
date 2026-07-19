@echo off
setlocal

set "ROOT=%~dp0.."
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"

if not exist "%CSC%" (
  echo Could not find the .NET Framework C# compiler.
  exit /b 1
)

"%CSC%" /nologo /target:winexe /optimize+ ^
  /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll ^
  /out:"%ROOT%\FH6CollectionLauncher.exe" ^
  "%ROOT%\launcher\FH6CollectionLauncher.cs"

if errorlevel 1 exit /b 1
echo Built: %ROOT%\FH6CollectionLauncher.exe
