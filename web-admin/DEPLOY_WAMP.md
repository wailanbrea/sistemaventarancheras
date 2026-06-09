# Despliegue en Windows Server con WAMP (Apache)

## 1) Build del panel
```bash
git pull
npm install
npm run build
```

## 2) Publicar build
Copiar todo el contenido de:
`C:\xampp\php\www\VentasRancheras\web-admin\dist\`
a:
`C:\wamp64\www\ventasrancheras-admin\`

## 3) Habilitar módulos Apache
En WAMP, habilitar:
- `rewrite_module`
- `headers_module` (opcional recomendado)

## 4) Crear VirtualHost
Editar `httpd-vhosts.conf` (ruta típica `C:\wamp64\bin\apache\apache2.x.x\conf\extra\httpd-vhosts.conf`):

```apache
<VirtualHost *:80>
    ServerName admin.ventasrancheras.local
    DocumentRoot "C:/wamp64/www/ventasrancheras-admin"

    <Directory "C:/wamp64/www/ventasrancheras-admin">
        Options Indexes FollowSymLinks
        AllowOverride All
        Require all granted

        RewriteEngine On
        RewriteBase /
        RewriteCond %{REQUEST_FILENAME} !-f
        RewriteCond %{REQUEST_FILENAME} !-d
        RewriteRule . /index.html [L]
    </Directory>

    ErrorLog "logs/ventasrancheras-admin-error.log"
    CustomLog "logs/ventasrancheras-admin-access.log" common
</VirtualHost>
```

## 5) Hosts local (si aplica)
Agregar en `C:\Windows\System32\drivers\etc\hosts`:
```txt
127.0.0.1 admin.ventasrancheras.local
```

## 6) Reiniciar Apache
Reiniciar servicios desde WAMP.

## 7) Verificación
Abrir:
`http://admin.ventasrancheras.local/login`

Probar recarga directa en rutas internas, por ejemplo:
`http://admin.ventasrancheras.local/orders`
Debe seguir funcionando por el fallback SPA.

## 8) Flujo de actualización
Para cada despliegue:
1. `git pull`
2. `npm install`
3. `npm run build`
4. copiar `dist/` a `C:\wamp64\www\ventasrancheras-admin\`
5. (opcional) reiniciar Apache si aplica caché/headers

