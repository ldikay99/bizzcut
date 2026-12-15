cd ~/Documentos/bizzcut/proyectos/splash-bizzcut
google-chrome --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=1920,1080 --virtual-time-budget=3000 --allow-file-access-from-files --screenshot=$PWD/salida/splash_css@2x.png file://$PWD/css.html 2>/dev/null
python3 -c "
from PIL import Image
Image.open('salida/splash_css@2x.png').convert('RGB').resize((1920,1080),Image.LANCZOS).save('salida/splash_css.png')"
date +%T
