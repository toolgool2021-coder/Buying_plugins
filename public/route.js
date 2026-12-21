(() => {
  const name=location.pathname.split('/')[1];
  const params=new URLSearchParams(location.search);
  params.set("view",["login","admin","orders"].includes(name)?name:"login");
  location.replace("/?"+params);
})();
