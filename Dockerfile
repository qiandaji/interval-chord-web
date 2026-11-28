FROM nginx:alpine
COPY index.html style.css app.js analysis.js /usr/share/nginx/html/
COPY nginx.conf /etc/nginx/conf.d/default.conf
RUN chmod -R a+r /usr/share/nginx/html/ && chmod a+r /etc/nginx/conf.d/default.conf
EXPOSE 80
