#!/bin/sh
# Warms Laravel's caches from the container's environment before the main process starts.
# Runs for php-fpm (backend), queue:work and reverb:start; all share the same image.
set -e

cd /var/www/html

run_artisan() {
    if [ "$(id -u)" = "0" ]; then
        su -s /bin/sh www-data -c "php artisan $*"
    else
        php artisan "$@"
    fi
}

# Upload folders live on bind mounts (/data/swm/public, /data/swm/private) that hide the folders
# created in the image, so public/* symlinks would dangle and uploads fail. Recreate them here.
if [ "$(id -u)" = "0" ]; then
    for dir in user/img user/signature driver/img Uploads/UlbOfficers documents/Uploads/UlbNotice UlbLog; do
        mkdir -p "storage/app/public/$dir"
    done
    # Deactivation documents are private: public/Uploads/<name> must resolve into the private mount.
    for name in SwmDeactivation SwmTranDeactivation; do
        private_dir="storage/app/private/Uploads/$name"
        link="storage/app/public/Uploads/$name"
        mkdir -p "$private_dir"
        if [ -d "$link" ] && [ ! -L "$link" ]; then
            # Files uploaded before this fix landed in the public mount; move them, never overwrite.
            cp -a -n "$link/." "$private_dir/" && rm -rf "$link"
        fi
        [ -L "$link" ] || ln -s "../../private/Uploads/$name" "$link"
    done
    chown -R www-data:www-data storage/app/public storage/app/private
    find storage/app/public storage/app/private -type d -exec chmod 2775 {} +
    find storage/app/public storage/app/private -type f -exec chmod 0664 {} +
fi

if [ "${APP_ENV:-production}" = "production" ]; then
    run_artisan config:cache >/dev/null
    run_artisan route:cache >/dev/null
    run_artisan event:cache >/dev/null
    # Compiled views live on a shared volume; only the web container writes them.
    if [ "$1" = "php-fpm" ]; then
        run_artisan view:cache >/dev/null
    fi
else
    run_artisan optimize:clear >/dev/null
fi

exec docker-php-entrypoint "$@"
