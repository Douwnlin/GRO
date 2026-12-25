; GRO installer: small download-and-install setup (the app runtime is fetched from Electron's official release).
Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!ifndef VERSION
  !define VERSION "1.2.0"
!endif
Name "GRO"
OutFile "GRO-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\GRO"
InstallDirRegKey HKCU "Software\GRO" "InstallDir"
RequestExecutionLevel user
BrandingText "GRO ${VERSION}"
!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "Install"
  ${If} ${Silent}
    Sleep 2500                       ; an update: give the running GRO a moment to close
  ${EndIf}
  CreateDirectory "$INSTDIR"
  InitPluginsDir
  SetOutPath "$PLUGINSDIR\app"
  File /r "app\*.*"
  SetOutPath "$PLUGINSDIR"
  File "install.ps1"
  DetailPrint "Preparing GRO (the first install downloads about 120 MB)..."
  nsExec::ExecToLog 'powershell -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\install.ps1" -Dest "$INSTDIR" -AppDir "$PLUGINSDIR\app"'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_ICONSTOP "GRO could not be installed. Check your internet connection and run the installer again.$\r$\n(Details are shown in the install window.)" /SD IDOK
    Abort
  ${EndIf}
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\GRO.lnk" "$INSTDIR\GRO.exe" "" "$INSTDIR\GRO.exe" 0
  CreateDirectory "$SMPROGRAMS\GRO"
  CreateShortCut "$SMPROGRAMS\GRO\GRO.lnk" "$INSTDIR\GRO.exe" "" "$INSTDIR\GRO.exe" 0
  CreateShortCut "$SMPROGRAMS\GRO\Uninstall GRO.lnk" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\GRO" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "DisplayName" "GRO"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "Publisher" "GRO"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "DisplayIcon" "$INSTDIR\GRO.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "NoRepair" 1
  Exec '"$INSTDIR\GRO.exe"'
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\GRO.lnk"
  RMDir /r "$SMPROGRAMS\GRO"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO"
  DeleteRegKey HKCU "Software\GRO"
  ; Your data (in %APPDATA%\gro) is kept on purpose, so reinstalling brings everything back.
SectionEnd
