FROM nginx:alpine
COPY index.html style.css app.js analysis.js /usr/share/nginx/html/
RUN chmod -R a+r /usr/share/nginx/html/
EXPOSE 80
