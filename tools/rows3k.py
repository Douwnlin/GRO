T='''Not connected|Nicht verbunden|Sin conectar|Non connecté|Non collegato|Não ligado|Не подключено|未连接
API keys stay on this device.|API-Schlüssel bleiben auf diesem Gerät.|Las claves API se quedan en este dispositivo.|Les clés API restent sur cet appareil.|Le chiavi API restano su questo dispositivo.|As chaves API ficam neste dispositivo.|API-ключи остаются на этом устройстве.|API 密钥仅保存在本设备。
The web app is always up to date.|Die Web-App ist immer aktuell.|La app web siempre está actualizada.|L'application web est toujours à jour.|L'app web è sempre aggiornata.|A aplicação web está sempre atualizada.|Веб-приложение всегда актуально.|网页版始终是最新版本。
Advanced|Erweitert|Avanzado|Avancé|Avanzate|Avançado|Дополнительно|高级
Update address|Update-Adresse|Dirección de actualización|Adresse de mise à jour|Indirizzo di aggiornamento|Endereço de atualização|Адрес обновлений|更新地址
Encrypted on this device|Auf diesem Gerät verschlüsselt|Cifrado en este dispositivo|Chiffré sur cet appareil|Cifrato su questo dispositivo|Cifrado neste dispositivo|Зашифровано на этом устройстве|已在本设备加密
Lock now|Jetzt sperren|Bloquear ahora|Verrouiller|Blocca ora|Bloquear agora|Заблокировать сейчас|立即锁定
Auto-lock|Automatisch sperren|Bloqueo automático|Verrouillage auto|Blocco automatico|Bloqueio automático|Автоблокировка|自动锁定
Lock when I switch away|Beim Wechseln sperren|Bloquear al cambiar de ventana|Verrouiller quand je change de fenêtre|Blocca quando cambio finestra|Bloquear ao mudar de janela|Блокировать при переключении|切换窗口时锁定
Security checks ✓|Sicherheitsprüfungen ✓|Comprobaciones de seguridad ✓|Contrôles de sécurité ✓|Controlli di sicurezza ✓|Verificações de segurança ✓|Проверки безопасности ✓|安全检查 ✓
Security checks !|Sicherheitsprüfungen !|Comprobaciones de seguridad !|Contrôles de sécurité !|Controlli di sicurezza !|Verificações de segurança !|Проверки безопасности !|安全检查 !
Change passphrase|Passphrase ändern|Cambiar frase de contraseña|Changer la phrase secrète|Cambia passphrase|Alterar frase-passe|Сменить парольную фразу|更改密码短语
A forgotten passphrase cannot be recovered.|Eine vergessene Passphrase kann nicht wiederhergestellt werden.|Una frase olvidada no se puede recuperar.|Une phrase oubliée est irrécupérable.|Una passphrase dimenticata non si recupera.|Uma frase-passe esquecida não se recupera.|Забытую фразу восстановить нельзя.|忘记密码短语将无法恢复。
Recent activity|Letzte Aktivität|Actividad reciente|Activité récente|Attività recente|Atividade recente|Недавняя активность|最近活动
Download encrypted backup|Verschlüsseltes Backup laden|Descargar copia cifrada|Télécharger la sauvegarde chiffrée|Scarica backup cifrato|Transferir cópia cifrada|Скачать зашифрованную копию|下载加密备份
Live|Live|En directo|En direct|In diretta|Em direto|В реальном времени|实时
Up to date|Aktuell|Actualizado|À jour|Aggiornato|Atualizado|Актуально|已是最新
Syncing…|Synchronisiert…|Sincronizando…|Synchronisation…|Sincronizzazione…|A sincronizar…|Синхронизация…|同步中…
Sync now|Jetzt synchronisieren|Sincronizar ahora|Synchroniser|Sincronizza ora|Sincronizar agora|Синхронизировать|立即同步
Server and options|Server und Optionen|Servidor y opciones|Serveur et options|Server e opzioni|Servidor e opções|Сервер и параметры|服务器与选项
Turn off sync|Synchronisation ausschalten|Desactivar sincronización|Désactiver la synchro|Disattiva sincronizzazione|Desativar sincronização|Выключить синхронизацию|关闭同步
Turn off and delete server copy|Ausschalten und Serverkopie löschen|Desactivar y borrar la copia del servidor|Désactiver et supprimer la copie serveur|Disattiva ed elimina la copia sul server|Desativar e apagar a cópia do servidor|Выключить и удалить копию на сервере|关闭并删除服务器副本
Use the same address and passphrase on every device. A forgotten passphrase cannot be recovered.|Nutze auf jedem Gerät dieselbe Adresse und Passphrase. Eine vergessene Passphrase kann nicht wiederhergestellt werden.|Usa la misma dirección y frase en todos los dispositivos. Una frase olvidada no se puede recuperar.|Utilisez la même adresse et phrase sur chaque appareil. Une phrase oubliée est irrécupérable.|Usa lo stesso indirizzo e passphrase su ogni dispositivo. Una passphrase dimenticata non si recupera.|Use o mesmo endereço e frase em todos os dispositivos. Uma frase esquecida não se recupera.|Используйте один адрес и фразу на всех устройствах. Забытую фразу восстановить нельзя.|所有设备使用相同的地址和密码短语。忘记后无法恢复。
Server address|Serveradresse|Dirección del servidor|Adresse du serveur|Indirizzo del server|Endereço do servidor|Адрес сервера|服务器地址
Turn on sync|Synchronisation einschalten|Activar sincronización|Activer la synchro|Attiva sincronizzazione|Ativar sincronização|Включить синхронизацию|开启同步'''
ROWS=[tuple(l.split('|')) for l in T.split('\n')]
