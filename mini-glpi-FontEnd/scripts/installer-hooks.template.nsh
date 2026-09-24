!include "WinMessages.nsh"

!macro WHACRI_STOP_INSTALLED_SERVER
  DetailPrint "Encerrando os componentes do WHACRI Servidor..."

  ; Solicita primeiro o fechamento normal para permitir que o Tauri finalize
  ; seus filhos e grave o banco antes da protecao forcada.
  FindWindow $0 "" "WHACRI"
  IntCmp $0 0 whacri_run_stop_helper
    SendMessage $0 ${WM_CLOSE} 0 0 /TIMEOUT=5000
    Sleep 5000

  whacri_run_stop_helper:
  nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand __WHACRI_STOP_SCRIPT_BASE64__'
  Pop $1
  Pop $2
  IntCmp $1 0 whacri_stop_complete
    MessageBox MB_OK|MB_ICONSTOP "Nao foi possivel encerrar todos os componentes do WHACRI. Reinicie o Windows e execute o instalador antes de abrir o WHACRI. Detalhes: $TEMP\whacri-installer-stop.log"
    Abort

  whacri_stop_complete:
  Sleep 1000
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro WHACRI_STOP_INSTALLED_SERVER
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro WHACRI_STOP_INSTALLED_SERVER
!macroend
