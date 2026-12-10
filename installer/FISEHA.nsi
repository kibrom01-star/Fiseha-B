; ==============================================================================
; FISEHA Windows Installer Script (NSIS)
; Native Windows Desktop Installer for FISEHA HCB FACTORY
; Built for C# WinForms + .NET 10 + WebView2 + SQLite
; ==============================================================================

!define PRODUCT_NAME "FISEHA"
!define PRODUCT_VERSION "2.1.18"
!define PRODUCT_PUBLISHER "FISEHA HCB FACTORY"
!define PRODUCT_WEB_SITE "https://fiseha.local"
!define PRODUCT_DIR_REGKEY "Software\Microsoft\Windows\CurrentVersion\App Paths\FISEHA.Desktop.exe"
!define PRODUCT_UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCT_NAME}"
!define PRODUCT_UNINST_ROOT_KEY "HKLM"

SetCompressor lzma

Name "${PRODUCT_NAME} ${PRODUCT_VERSION}"
OutFile "FISEHA-Setup.exe"
InstallDir "$PROGRAMFILES64\FISEHA"
InstallDirRegKey HKLM "${PRODUCT_DIR_REGKEY}" ""
ShowInstDetails show
ShowUnInstDetails show
RequestExecutionLevel admin

; UI Configuration
!include "MUI2.nsh"
!include "LogicLib.nsh"

!define MUI_ABORTWARNING
!define MUI_ICON "..\FISEHA.Desktop\Resources\fiseha.ico"
!define MUI_UNICON "..\FISEHA.Desktop\Resources\fiseha.ico"

; Installer Pages
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\FISEHA.Desktop.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch FISEHA Manufacturing Management System"
!insertmacro MUI_PAGE_FINISH

; Uninstaller Pages
!insertmacro MUI_UNPAGE_WELCOME
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

!insertmacro MUI_LANGUAGE "English"

; ------------------------------------------------------------------------------
; Pre-Install Verification: Check for Microsoft WebView2 Runtime
; ------------------------------------------------------------------------------
Function .onInit
  ; Check 64-bit and 32-bit registry keys for WebView2 runtime
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $0 == ""
    ReadRegStr $0 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${EndIf}
  ${If} $0 == ""
    ReadRegStr $0 HKCU "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${EndIf}

  ${If} $0 == ""
    MessageBox MB_YESNO|MB_ICONEXCLAMATION \
      "Microsoft Edge WebView2 Runtime is required to run FISEHA on Windows.$\r$\n$\r$\nIt does not appear to be currently installed on this system.$\r$\nWould you like to continue installation anyway?" \
      IDYES ContinueInstall IDNO AbortInstall
    AbortInstall:
      Abort
    ContinueInstall:
  ${EndIf}
FunctionEnd

; ------------------------------------------------------------------------------
; Primary Installation Section
; ------------------------------------------------------------------------------
Section "CoreFiles" SEC01
  SetOutPath "$INSTDIR"
  SetOverwrite try

  ; Copy published .NET 10 WinForms application files, SQLite libraries, and bundled React wwwroot
  File /r "..\FISEHA.Desktop\bin\Release\net10.0-windows\win-x64\publish\*.*"

  ; Create Start Menu shortcuts
  CreateDirectory "$SMPROGRAMS\FISEHA"
  CreateShortCut "$SMPROGRAMS\FISEHA\FISEHA.lnk" "$INSTDIR\FISEHA.Desktop.exe" "" "$INSTDIR\FISEHA.Desktop.exe" 0
  CreateShortCut "$SMPROGRAMS\FISEHA\Uninstall FISEHA.lnk" "$INSTDIR\uninst.exe" "" "$INSTDIR\uninst.exe" 0

  ; Create Desktop shortcut
  CreateShortCut "$DESKTOP\FISEHA.lnk" "$INSTDIR\FISEHA.Desktop.exe" "" "$INSTDIR\FISEHA.Desktop.exe" 0
SectionEnd

; ------------------------------------------------------------------------------
; Windows Registry & Add/Remove Programs Registration
; ------------------------------------------------------------------------------
Section -AdditionalIcons
  WriteRegStr HKLM "${PRODUCT_DIR_REGKEY}" "" "$INSTDIR\FISEHA.Desktop.exe"
  WriteUninstaller "$INSTDIR\uninst.exe"
  WriteRegStr HKLM "${PRODUCT_UNINST_KEY}" "DisplayName" "FISEHA — Hollow Concrete Block Manufacturing Management System"
  WriteRegStr HKLM "${PRODUCT_UNINST_KEY}" "UninstallString" "$INSTDIR\uninst.exe"
  WriteRegStr HKLM "${PRODUCT_UNINST_KEY}" "DisplayIcon" "$INSTDIR\FISEHA.Desktop.exe"
  WriteRegStr HKLM "${PRODUCT_UNINST_KEY}" "DisplayVersion" "${PRODUCT_VERSION}"
  WriteRegStr HKLM "${PRODUCT_UNINST_KEY}" "Publisher" "${PRODUCT_PUBLISHER}"
  WriteRegStr HKLM "${PRODUCT_UNINST_KEY}" "URLInfoAbout" "${PRODUCT_WEB_SITE}"
  WriteRegDWORD HKLM "${PRODUCT_UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${PRODUCT_UNINST_KEY}" "NoRepair" 1
SectionEnd

; ------------------------------------------------------------------------------
; Clean Uninstaller
; ------------------------------------------------------------------------------
Section Uninstall
  ; Remove application binaries
  Delete "$INSTDIR\uninst.exe"
  RMDir /r "$INSTDIR"

  ; Remove shortcuts
  Delete "$SMPROGRAMS\FISEHA\FISEHA.lnk"
  Delete "$SMPROGRAMS\FISEHA\Uninstall FISEHA.lnk"
  RMDir "$SMPROGRAMS\FISEHA"
  Delete "$DESKTOP\FISEHA.lnk"
  Delete "$SMSTARTUP\FISEHA.lnk"

  ; Remove registry keys
  DeleteRegKey HKLM "${PRODUCT_UNINST_KEY}"
  DeleteRegKey HKLM "${PRODUCT_DIR_REGKEY}"
  DeleteRegValue HKCU "SOFTWARE\Microsoft\Windows\CurrentVersion\Run" "FISEHAManufacturing"

  ; CRITICAL DATA PRESERVATION NOTICE:
  ; The local SQLite production database and backups located in %LOCALAPPDATA%\FISEHA
  ; are intentionally preserved so user manufacturing history is never lost during updates.

  SetAutoClose true
SectionEnd
