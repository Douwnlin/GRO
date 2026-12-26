; GRO installer: small download-and-install setup (the app runtime is fetched from Electron's official release).
Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!ifndef VERSION
  !define VERSION "1.5.2"
!endif
Name "GRO"
OutFile "GRO-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\GRO"
InstallDirRegKey HKCU "Software\GRO" "InstallDir"
RequestExecutionLevel user
BrandingText "GRO ${VERSION}"
!define MUI_ABORTWARNING
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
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
  SetOutPath "$INSTDIR"
  File /oname=gro.ico "icon.ico"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\GRO.lnk" "$INSTDIR\GRO.exe" "" "$INSTDIR\gro.ico" 0
  CreateDirectory "$SMPROGRAMS\GRO"
  CreateShortCut "$SMPROGRAMS\GRO\GRO.lnk" "$INSTDIR\GRO.exe" "" "$INSTDIR\gro.ico" 0
  CreateShortCut "$SMPROGRAMS\GRO\Uninstall GRO.lnk" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\GRO" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Classes\AppUserModelId\app.gro.desktop" "DisplayName" "GRO"
  WriteRegStr HKCU "Software\Classes\AppUserModelId\app.gro.desktop" "IconUri" "$INSTDIR\gro.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "DisplayName" "GRO"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "Publisher" "GRO"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "DisplayIcon" "$INSTDIR\gro.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO" "NoRepair" 1
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'   ; refresh Windows' icon cache
  Exec '"$INSTDIR\GRO.exe"'
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\GRO.lnk"
  RMDir /r "$SMPROGRAMS\GRO"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GRO"
  DeleteRegKey HKCU "Software\GRO"
  DeleteRegKey HKCU "Software\Classes\AppUserModelId\app.gro.desktop"
  ; Your data (in %APPDATA%\gro) is kept on purpose, so reinstalling brings everything back.
SectionEnd
